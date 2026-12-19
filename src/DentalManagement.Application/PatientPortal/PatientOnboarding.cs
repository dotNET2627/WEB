using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Patients;

namespace DentalManagement.Application.PatientPortal;

public sealed record CreatePortalProfileCommand(
    Guid ClinicId, string? FullName, string? PhoneNumber, DateOnly? DateOfBirth, bool Consent);

/// <summary>
/// Bệnh nhân tự tạo hồ sơ tại chi nhánh sau khi đăng nhập cổng.
/// Hồ sơ mới luôn ở trạng thái <see cref="PatientVerificationStatus.Pending"/> và chưa có mã bệnh nhân;
/// nhân viên xác minh sau để cấp mã. Không tự liên kết hồ sơ đã có.
/// </summary>
public sealed class PatientOnboarding(
    PatientPortalAccess access, PortalProfileResolver profiles, IPatientAccountLinkRepository links,
    IPatientRepository patients, IClinicRepository clinics, ITransactionRunner transactions,
    IPatientAccountRepository accounts, IAuditRepository audit, IClock clock)
{
    public const string ConsentVersion = "portal-onboarding-v1";
    public static readonly TimeSpan OnboardingLease = TimeSpan.FromMinutes(5);

    public async Task<Result> CreateAsync(string? sessionToken, CreatePortalProfileCommand command,
        string? ip, CancellationToken ct)
    {
        var account = await access.AuthenticateAccountAsync(sessionToken, ct);
        if (account is null)
            return Result.Failure("portal.unauthorized", "Phiên tài khoản đã hết hạn. Vui lòng đăng nhập lại.");

        var fullName = command.FullName?.Trim();
        if (string.IsNullOrEmpty(fullName) || fullName.Length > 200)
            return Result.Failure("portal.invalid_profile", "Nhập họ tên từ 1 đến 200 ký tự.");
        if (MobilePhone.Normalize(command.PhoneNumber) is null)
            return Result.Failure("portal.invalid_profile", "Số điện thoại không hợp lệ.");
        if (command.DateOfBirth is { } dateOfBirth &&
            dateOfBirth > DateOnly.FromDateTime(clock.UtcNow.UtcDateTime))
            return Result.Failure("portal.invalid_profile", "Ngày sinh không được ở tương lai.");
        if (!command.Consent)
            return Result.Failure("portal.invalid_profile", "Bạn cần đồng ý lưu thông tin cá nhân để tạo hồ sơ.");
        if (await clinics.GetByIdAsync(command.ClinicId, ct) is not { IsActive: true })
            return Result.Failure("portal.clinic_unavailable", "Chi nhánh không tồn tại hoặc đã ngừng hoạt động.");

        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                if (await access.IsAccountLockedAsync(account, token))
                    return Result.Failure("portal.locked", "Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám.");
                // Dùng resolver để chặn cả liên kết legacy trong patientPortalAccess.
                if (await profiles.ResolveAccountAsync(account, null, token) is not
                    { Status: PortalAccessStatus.RecordRequired })
                    return Result.Failure("portal.profile_exists", "Tài khoản đã có hồ sơ bệnh nhân.");

                var now = clock.UtcNow;
                // Claim chống double-submit; nằm trong transaction nên rollback nếu tạo hồ sơ lỗi.
                if (!await accounts.TryBeginOnboardingAsync(account, now, OnboardingLease, token))
                    return Result.Failure("portal.profile_exists", "Tài khoản đã có hồ sơ bệnh nhân.");

                var patient = new Patient(Guid.NewGuid(), fullName, PatientSource.Portal,
                    PatientVerificationStatus.Pending);
                patient.UpdateContact(fullName, command.PhoneNumber, command.DateOfBirth);
                patient.AddClinic(command.ClinicId, null, null, now);
                await patients.AddAsync(patient, token);
                await links.CreateAsync(new PatientAccountLink(Guid.NewGuid(), account.SubjectHash,
                    account.Provider, patient.Id, command.ClinicId, PortalProfileRelationship.Self,
                    ConsentVersion, now, now, null, null, null, null), token);
                await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip, "portal.profile_created",
                    "patient", patient.Id, null, null, null, command.ClinicId), token);
                return Result.Success();
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            // Unique identity/link indexes; Pending hồ sơ không sinh mã nên không có DuplicatePatientCodeException.
            return Result.Failure("portal.profile_exists", "Tài khoản đã có hồ sơ bệnh nhân.");
        }
    }
}
