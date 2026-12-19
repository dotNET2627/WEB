using System.Globalization;
using System.Security.Cryptography;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Patients;

namespace DentalManagement.Application.PatientPortal;

public sealed record RecordLoginOptions(IReadOnlySet<Guid> DemoPatients);
public sealed record RecordLoginRequest(string? Action, string? PatientCode, string? BirthDate, string? Email, string? Code);
public sealed record RecordLoginStep(string? EmailHint, bool CanSkip, bool Sent = false, PortalSession? Session = null);

public sealed class PatientRecordLogin(IPatientRepository patients, IClinicRepository clinics,
    IPatientPortalAccessRepository access, ITransactionRunner transactions, IAuditRepository audit,
    IPortalEmailSender mail, RecordLoginOptions options, IClock clock)
{
    public async Task<Result<RecordLoginStep>> RunAsync(RecordLoginRequest request, string? ip, CancellationToken ct)
    {
        var code = request.PatientCode?.Trim().ToUpperInvariant();
        if (code is not { Length: > 0 and <= 50 } ||
            !DateOnly.TryParseExact(request.BirthDate?.Trim(), ["ddMMyyyy", "dd/MM/yyyy", "dd-MM-yyyy", "yyyy-MM-dd"],
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var dob))
            return Invalid();
        var patient = await patients.FindByCodeAsync(code, ct);
        if (patient is null || patient.DateOfBirth != dob || patient.VerificationStatus != PatientVerificationStatus.Verified)
            return Invalid();

        // Never guess which clinic's record to open for a multi-clinic patient.
        if (patient.Clinics.Count != 1)
            return Fail("clinic", "Vui lòng dùng mã kích hoạt của chi nhánh để mở đúng hồ sơ.");
        var identity = new PatientPortalIdentity(patient.Id, patient.Clinics.Single().ClinicId);
        if (await clinics.GetByIdAsync(identity.ClinicId, ct) is not { IsActive: true }) return Invalid();
        if (await access.IsLockedAsync(identity, ct))
            return Fail("locked", "Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám.");

        var hint = patient.Email is { } email ? email[..1] + "***@" + email.Split('@')[^1] : null;
        var canSkip = patient.Email is null && options.DemoPatients.Contains(patient.Id);
        if (request.Action == "lookup")
            return Result<RecordLoginStep>.Success(new(hint, canSkip));

        var skip = request.Action == "skip";
        if (skip && !canSkip) return Fail("verification", "Cần xác minh trước khi mở hồ sơ này.");
        var address = PatientCredentials.NormalizeEmail(patient.Email ?? request.Email);
        if (!skip && address is null) return Fail("email", "Hãy nhập địa chỉ email hợp lệ.");
        var now = clock.UtcNow;
        string Digest(string value) => PatientPortalAccess.Hash($"record:{patient.Id:N}:{dob:yyyyMMdd}:{address}:{value}");
        if (request.Action == "send")
        {
            if (!mail.Configured)
                return Fail("unavailable", "Phòng khám chưa cấu hình Gmail. Bạn có thể dùng mã kích hoạt tại quầy.");
            var otp = Convert.ToHexString(RandomNumberGenerator.GetBytes(6));
            // A mailbox supplied by the visitor cannot by itself prove ownership of a medical record.
            var approval = patient.Email is null && !canSkip ? PatientCredentials.EmailHash(address!) : null;
            var reserved = await transactions.ExecuteAsync(async token =>
            {
                if (!await access.ReserveLoginCodeAsync(identity, approval, Digest(otp), now, token)) return false;
                await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip, "portal.record_code", "patient",
                    identity.PatientId, null, null, null, identity.ClinicId), token);
                return true;
            }, ct);
            if (!reserved) return Fail("not_ready", "Nếu vừa lấy mã, hãy chờ 60 giây. Nếu chưa có email trong hồ sơ, hãy nhờ phòng khám xác nhận địa chỉ.");
            if (!await mail.SendAsync(address!, otp, ct))
                return Fail("unavailable", "Gửi thư chưa thành công. Vui lòng thử lại sau 60 giây.");
            return Result<RecordLoginStep>.Success(new(hint, canSkip, true));
        }

        var submitted = request.Code?.Trim().ToUpperInvariant();
        if (!skip && (request.Action != "verify" || submitted is not { Length: 12 } || !submitted.All(Uri.IsHexDigit)))
            return Fail("code", "Nhập đủ 12 ký tự trong email.");
        var session = new PortalSession(PatientPortalAccess.NewSecret(), now.AddDays(7));
        var opened = await transactions.ExecuteAsync(async token =>
        {
            if (!await access.OpenRecordSessionAsync(identity, skip ? null : Digest(submitted!),
                PatientPortalAccess.Hash(session.Token), now, session.ExpiresAt, token)) return false;
            if (!skip && patient.Email is null)
            {
                if (!await patients.SetMissingEmailAsync(patient.Id, address!, token))
                    throw new InvalidOperationException("Patient contact changed during email confirmation.");
            }
            await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip,
                skip ? "portal.demo_login" : "portal.record_login", "patient", patient.Id, null, null, null, identity.ClinicId), token);
            return true;
        }, ct);
        return opened ? Result<RecordLoginStep>.Success(new(null, false, Session: session))
            : Fail("code", "Mã chưa đúng, đã sử dụng hoặc hết hạn. Vui lòng kiểm tra lại.");
    }

    private static Result<RecordLoginStep> Invalid() => Fail("invalid", "Mã bệnh nhân hoặc ngày sinh chưa đúng.");
    private static Result<RecordLoginStep> Fail(string code, string message) => Result<RecordLoginStep>.Failure(code, message);
}
