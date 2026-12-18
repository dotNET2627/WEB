using System.Net.Mail;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Identity;

namespace DentalManagement.Application.Clinics;

public sealed class ClinicLoginAccount(IUserRepository users, IRoleRepository roles, IPasswordHasher passwords,
    ICurrentUser actor, IClock clock)
{
    // A clinic's dedicated login shares its identifier across the clinics and users collections.
    public async Task<Result> SyncAsync(Clinic clinic, string? password, bool statusChanged, CancellationToken ct)
    {
        var account = await users.GetByIdAsync(clinic.Id, ct);
        if (account is null && password is null) return Result.Success();

        var email = clinic.Email;
        if (string.IsNullOrWhiteSpace(email) || !MailAddress.TryCreate(email, out var parsed) || parsed.Address != email)
            return Result.Failure("clinic.invalid_email", "Nhập email đăng nhập hợp lệ cho chi nhánh.");
        if (password is not null && (string.IsNullOrWhiteSpace(password) || password.Length is < 12 or > 128))
            return Result.Failure("clinic.invalid_password", "Mật khẩu phải từ 12 đến 128 ký tự.");

        if ((password is not null || account?.Email != email) && !actor.Roles.Contains("SuperAdmin"))
            return Result.Failure("clinic.account_forbidden", "Chỉ quản trị hệ thống được đổi thông tin đăng nhập.");
        if (account?.Email != email && await users.ExistsByEmailAsync(email, ct))
            return Result.Failure("clinic.duplicate_email", "Email đăng nhập đã thuộc về một tài khoản khác.");

        if (account is null)
        {
            var role = await roles.GetByNameAsync("Receptionist", ct);
            if (role is null) return Result.Failure("clinic.missing_role", "Chưa cấu hình vai trò lễ tân.");
            account = new User(clinic.Id, email, clinic.Name, passwords.Hash(password!), clinic.Id);
            account.AssignRole(role.Id, clinic.Id, actor.UserId, clock.UtcNow);
            if (!clinic.IsActive) account.Deactivate();
            await users.AddAsync(account, ct);
            return Result.Success();
        }

        if (!statusChanged && password is null && account.Email == email && account.FullName == clinic.Name)
            return Result.Success();
        if (account.Email != email) account.ChangeEmail(email);
        if (account.FullName != clinic.Name) account.UpdateContact(clinic.Name, account.Phone, account.Address);
        if (password is not null) account.ChangePassword(passwords.Hash(password));
        if (statusChanged && clinic.IsActive) account.Activate();
        if (!clinic.IsActive) account.Deactivate();
        await users.UpdateAsync(account, ct);
        return Result.Success();
    }

    public async Task DisableAsync(Guid clinicId, CancellationToken ct)
    {
        var account = await users.GetByIdAsync(clinicId, ct);
        if (account is null) return;
        account.Deactivate();
        await users.UpdateAsync(account, ct);
    }
}
