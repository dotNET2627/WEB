using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.PatientPortal;

public sealed class PatientCredentials(IPatientCredentialRepository credentials, IPatientAccountRepository accounts,
    IPasswordHasher passwords, IClock clock, IPatientAccountLock accountLock)
{
    public async Task<Result<PortalSession>> RegisterAsync(string? fullName, string? email, string? password, CancellationToken ct)
    {
        var normalized = NormalizeEmail(email);
        if (normalized is null || string.IsNullOrWhiteSpace(fullName) || fullName.Trim().Length > 150 ||
            string.IsNullOrWhiteSpace(password) || password.Length < 12 || password.Length > 128)
            return Result<PortalSession>.Failure("account.invalid",
                "Nhập họ tên, email hợp lệ và mật khẩu từ 12 đến 128 ký tự.");

        var credential = new PatientCredential(EmailHash(normalized), passwords.Hash(password));
        if (!await credentials.CreateAsync(credential, fullName.Trim(), clock.UtcNow, ct))
            return Result<PortalSession>.Failure("account.registration_failed",
                "Chưa thể đăng ký với email này. Hãy kiểm tra thông tin hoặc đăng nhập nếu đã có tài khoản.");
        return Result<PortalSession>.Success(await StartSessionAsync(credential.SubjectHash, ct));
    }

    public async Task<Result<PortalSession>> LoginAsync(string? email, string? password, CancellationToken ct)
    {
        var normalized = NormalizeEmail(email);
        var credential = normalized is null ? null : await credentials.FindAsync(EmailHash(normalized), ct);
        if (credential is null || password is null || password.Length > 128)
        {
            passwords.PerformDummyVerification();
            return InvalidLogin();
        }
        if (!passwords.Verify(password, credential.PasswordHash)) return InvalidLogin();
        if (await accountLock.IsAccountLockedAsync(new(PatientIdentityProvider.Email, credential.SubjectHash), ct))
            return Result<PortalSession>.Failure("portal.locked", "Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám.");
        return Result<PortalSession>.Success(await StartSessionAsync(credential.SubjectHash, ct));
    }

    private async Task<PortalSession> StartSessionAsync(string hash, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var session = new PortalSession(PatientPortalAccess.NewSecret(), now.AddDays(7));
        if (!await accounts.StartSessionAsync(new(PatientIdentityProvider.Email, hash),
            PatientPortalAccess.Hash(session.Token), session.ExpiresAt, now, false, ct))
            throw new InvalidOperationException("The registered account could not start a session.");
        return session;
    }

    private static Result<PortalSession> InvalidLogin() =>
        Result<PortalSession>.Failure("account.invalid_login", "Email hoặc mật khẩu chưa đúng.");

    internal static string EmailHash(string email) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("email:" + email)));

    internal static string? NormalizeEmail(string? email)
    {
        var value = email?.Trim();
        return value is { Length: > 0 and <= 254 } && MailAddress.TryCreate(value, out var address) &&
            string.Equals(value, address.Address, StringComparison.OrdinalIgnoreCase)
            ? value.ToLowerInvariant() : null;
    }
}
