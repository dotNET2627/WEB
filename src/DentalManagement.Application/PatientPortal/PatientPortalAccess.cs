using System.Security.Cryptography;
using System.Text;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.PatientPortal;

public sealed record PortalInvitation(string Code, DateTimeOffset ExpiresAt);
public sealed record PortalSession(string Token, DateTimeOffset ExpiresAt);

public sealed class PatientPortalAccess(
    IPatientPortalAccessRepository access, IPatientAccountLinkRepository links, PortalProfileResolver profiles,
    IPatientRepository patients, IClinicRepository clinics, IAuditRepository audit, ITransactionRunner transactions,
    IClock clock, IPatientAccountRepository accounts)
{
    public async Task<Result<PatientPortalAccessState>> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        if (await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct) is null)
            return Result<PatientPortalAccessState>.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");
        var state = await access.GetStateAsync(identity, ct) ?? new(null, null);
        var linked = (await links.GetByPatientAsync(identity.ClinicId, identity.PatientId, ct))
            .Select(link => new PatientPortalLinkedAccount(link.Provider, link.Relationship, link.CreatedAt,
                link.VerifiedAt, link.LastUsedAt))
            .ToArray();
        return Result<PatientPortalAccessState>.Success(state with
        {
            GoogleLinked = state.GoogleLinked || linked.Any(account => account.Provider == PatientIdentityProvider.Google),
            MicrosoftLinked = state.MicrosoftLinked || linked.Any(account => account.Provider == PatientIdentityProvider.Microsoft),
            EmailLinked = state.EmailLinked || linked.Any(account => account.Provider == PatientIdentityProvider.Email),
            Accounts = linked
        });
    }

    public Task<Result<PortalInvitation>> IssueAsync(PatientPortalIdentity identity, Guid staffId, string? ip, CancellationToken ct) =>
        transactions.ExecuteAsync(async token =>
        {
            if (await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, token) is null)
                return Result<PortalInvitation>.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");

            var now = clock.UtcNow;
            var invite = new PortalInvitation(NewSecret(), now.AddMinutes(15));
            await access.IssueAsync(identity, Hash(invite.Code), invite.ExpiresAt, token);
            await audit.AppendAsync(new(Guid.NewGuid(), now, staffId, ip, "portal.invite", "patient",
                identity.PatientId, null, null, null, identity.ClinicId), token);
            return Result<PortalInvitation>.Success(invite);
        }, ct);

    public Task<Result> SetLockedAsync(PatientPortalIdentity identity, bool locked, Guid staffId, string? ip, CancellationToken ct) =>
        transactions.ExecuteAsync(async token =>
        {
            if (await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, token) is null)
                return Result.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");
            var now = clock.UtcNow;
            await access.SetLockedAsync(identity, locked, staffId, now, token);
            await audit.AppendAsync(new(Guid.NewGuid(), now, staffId, ip, locked ? "portal.lock" : "portal.unlock",
                "patient", identity.PatientId, null, null, null, identity.ClinicId), token);
            return Result.Success();
        }, ct);

    public Task<Result> RevokeAsync(PatientPortalIdentity identity, Guid staffId, string? ip, CancellationToken ct) =>
        transactions.ExecuteAsync(async token =>
        {
            if (await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, token) is null)
                return Result.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");

            await access.RevokeAsync(identity, token);
            await links.DeleteByPatientAsync(identity.ClinicId, identity.PatientId, token);
            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, staffId, ip, "portal.revoke", "patient",
                identity.PatientId, null, null, null, identity.ClinicId), token);
            return Result.Success();
        }, ct);

    public Task<Result> ApproveEmailAsync(PatientPortalIdentity identity, string? email, Guid staffId,
        string? ip, CancellationToken ct) => transactions.ExecuteAsync(async token =>
    {
        if (PatientCredentials.NormalizeEmail(email) is not { } address)
            return Result.Failure("portal.invalid_email", "Nhập địa chỉ email hợp lệ.");
        if (!await IsEnabledAsync(identity, token))
            return Result.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");
        var now = clock.UtcNow;
        await access.ApproveEmailAsync(identity, PatientCredentials.EmailHash(address), now.AddHours(24), token);
        await audit.AppendAsync(new(Guid.NewGuid(), now, staffId, ip, "portal.approve_email", "patient",
            identity.PatientId, null, null, null, identity.ClinicId), token);
        return Result.Success();
    }, ct);

    public async Task<Result> SendEmailCodeAsync(string? sessionToken, string? email, string? ip,
        IPortalEmailSender sender, CancellationToken ct)
    {
        var account = await AuthenticateAccountAsync(sessionToken, ct);
        if (account is null)
            return Result.Failure("portal.unauthorized", "Phiên đã hết hạn. Vui lòng đăng nhập lại.");
        if (account.Provider != PatientIdentityProvider.Email)
            return Result.Failure("portal.provider", "Hãy đăng nhập bằng email và mật khẩu để nhận mã, hoặc dùng mã cấp trực tiếp.");
        if (PatientCredentials.NormalizeEmail(email) is not { } address ||
            PatientCredentials.EmailHash(address) != account.SubjectHash)
            return Result.Failure("portal.invalid_email", "Hãy nhập đúng địa chỉ email bạn đã dùng để đăng nhập.");
        if (!sender.Configured)
            return Result.Failure("portal.mail_unavailable", "Phòng khám chưa cấu hình gửi thư. Bạn vẫn có thể nhập mã được cấp trực tiếp.");

        var code = Convert.ToHexString(RandomNumberGenerator.GetBytes(6));
        var issued = await transactions.ExecuteAsync(async token =>
        {
            var now = clock.UtcNow;
            var identity = await access.IssueEmailCodeAsync(account.SubjectHash, EmailCodeHash(account, code),
                now, now.AddMinutes(15), token);
            if (identity is null || !await IsEnabledAsync(identity, token)) return false;
            await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip, "portal.email_invite", "patient",
                identity.PatientId, null, null, null, identity.ClinicId), token);
            return true;
        }, ct);
        if (!issued)
            return Result.Failure("portal.no_approval", "Chờ 60 giây nếu bạn vừa lấy mã. Nếu vẫn chưa được, hãy nhờ phòng khám xác nhận email cho một hồ sơ.");
        // Send only after the database transaction commits. A retry must not send two messages.
        return await sender.SendAsync(address, code, ct) ? Result.Success()
            : Result.Failure("portal.mail_unavailable", "Chưa gửi được thư. Vui lòng thử lại sau 60 giây hoặc dùng mã cấp trực tiếp.");
    }

    private static string EmailCodeHash(PatientAccountIdentity account, string code) =>
        Hash("portal-email:" + account.SubjectHash + ":" + code);

    public async Task<PortalSession?> RedeemAsync(string? code, CancellationToken ct, bool allowGoogleLink = false, bool allowOtpLink = false)
    {
        if (Normalize(code) is not { } secret) return null;
        var now = clock.UtcNow;
        var inviteHash = Hash(secret);
        if (await access.FindInvitationAsync(inviteHash, now, ct) is { } invited && !await IsEnabledAsync(invited, ct))
            return null;
        var session = new PortalSession(NewSecret(), now.AddDays(7));
        var identity = await access.RedeemAsync(inviteHash, now, Hash(session.Token), session.ExpiresAt,
            allowGoogleLink ? now.AddMinutes(10) : null, allowOtpLink ? now.AddMinutes(10) : null, ct);
        if (identity is not null && await IsEnabledAsync(identity, ct)) return session;
        return null;
    }

    public async Task<PortalAccessResult> ResolveAsync(string? token, Guid? patientId, CancellationToken ct) =>
        await profiles.ResolveAsync(token, patientId, ct);

    public async Task<PortalAccessResult> SelectAsync(string? token, Guid patientId, CancellationToken ct)
    {
        var resolved = await profiles.ResolveAsync(token, patientId, ct);
        if (resolved.Status != PortalAccessStatus.Authenticated) return resolved;
        if (await AuthenticateAccountAsync(token, ct) is { } account)
            await transactions.ExecuteAsync(async transactionToken =>
                await links.TouchAsync(account.SubjectHash, patientId, clock.UtcNow, transactionToken), ct);
        return resolved;
    }

    public async Task<PatientPortalIdentity?> AuthenticateAsync(string? token, CancellationToken ct) =>
        await profiles.ResolveAsync(token, null, ct) is { Status: PortalAccessStatus.Authenticated, Identity: { } identity }
            ? identity : null;

    public async Task LogoutAsync(string? token, CancellationToken ct)
    {
        if (Normalize(token) is not { } secret) return;
        var hash = Hash(secret);
        await accounts.RevokeSessionAsync(hash, ct);
        await access.RevokeSessionAsync(hash, ct);
    }

    public async Task<string> CreateExternalChallengeAsync(PatientIdentityProvider provider, CancellationToken ct)
    {
        if (provider != PatientIdentityProvider.Google) throw new ArgumentOutOfRangeException(nameof(provider));
        var nonce = NewSecret();
        await access.StoreGoogleChallengeAsync(Hash(nonce), clock.UtcNow.AddMinutes(5), ct);
        return nonce;
    }

    public Task<bool> ConsumeExternalChallengeAsync(PatientIdentityProvider provider, string? nonce, CancellationToken ct) =>
        provider == PatientIdentityProvider.Google && Normalize(nonce) is { } secret
            ? access.ConsumeGoogleChallengeAsync(Hash(secret), clock.UtcNow, ct)
            : Task.FromResult(false);

    public async Task<PatientAccountIdentity?> AuthenticateAccountAsync(string? token, CancellationToken ct)
    {
        if (Normalize(token) is not { } secret) return null;
        var account = await accounts.FindSessionAsync(Hash(secret), clock.UtcNow, ct);
        return account is not null && SupportsAccount(account) ? account : null;
    }

    public async Task<bool> HasLinkedRecordAsync(PatientAccountIdentity account, CancellationToken ct) =>
        (await profiles.ResolveAccountAsync(account, null, ct)).Status is
            PortalAccessStatus.Authenticated or PortalAccessStatus.ProfileRequired;

    public async Task<bool> LinkAccountAsync(string? sessionToken, string? code, string? ip, CancellationToken ct)
    {
        var secret = code?.Trim().ToUpperInvariant();
        if (secret is not { Length: 12 or 64 } || !secret.All(Uri.IsHexDigit)) return false;
        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                var now = clock.UtcNow;
                var account = await AuthenticateAccountAsync(sessionToken, token);
                if (account is null || (secret.Length == 12 && account.Provider != PatientIdentityProvider.Email))
                    return false;
                var inviteHash = secret.Length == 12 ? EmailCodeHash(account, secret) : Hash(secret);
                if (await access.FindInvitationAsync(inviteHash, now, token) is not { } identity ||
                    !await IsEnabledAsync(identity, token))
                    return false;

                if (await links.FindAsync(account.SubjectHash, identity.PatientId, token) is not null)
                    return await access.RedeemInvitationAsync(inviteHash, now, token) is not null;

                if (await access.RedeemInvitationAsync(inviteHash, now, token) is null) return false;
                await links.CreateAsync(new PatientAccountLink(Guid.NewGuid(), account.SubjectHash, account.Provider,
                    identity.PatientId, identity.ClinicId, PortalProfileRelationship.Self, null, null, now, null,
                    now, null, null), token);
                await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip, "portal.account_link", "patient",
                    identity.PatientId, null, null, null, identity.ClinicId), token);
                return true;
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            return false;
        }
    }

    public async Task<bool> LinkGoogleAsync(string? token, string subject, Guid? patientId, string? ip, CancellationToken ct)
    {
        if (await profiles.ResolveAsync(token, patientId, ct) is not
            { Status: PortalAccessStatus.Authenticated, Identity: { } identity })
            return false;

        try
        {
            return await transactions.ExecuteAsync(async cancellationToken =>
            {
                var now = clock.UtcNow;
                if (!await IsEnabledAsync(identity, cancellationToken)) return false;
                var subjectHash = GoogleHash(subject);
                if (await links.FindAsync(subjectHash, identity.PatientId, cancellationToken) is null)
                    await links.CreateAsync(new PatientAccountLink(Guid.NewGuid(), subjectHash,
                        PatientIdentityProvider.Google, identity.PatientId, identity.ClinicId,
                        PortalProfileRelationship.Self, null, null, now, null, now, null, null), cancellationToken);
                await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip, "portal.google_link", "patient",
                    identity.PatientId, null, null, null, identity.ClinicId), cancellationToken);
                return true;
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            return true;
        }
    }

    public Task<bool> IsAccountLockedAsync(PatientAccountIdentity account, CancellationToken ct) =>
        access.IsAccountLockedAsync(account, ct);

    public Task<bool> IsAccountLockedAsync(PatientIdentityProvider provider, string subject, CancellationToken ct) =>
        access.IsAccountLockedAsync(new(provider, SubjectHash(provider, subject)), ct);

    public async Task<PortalSession?> StartAccountSessionAsync(PatientIdentityProvider provider, string subject,
        bool register, CancellationToken ct)
    {
        if (provider is not (PatientIdentityProvider.Google or PatientIdentityProvider.Email)) return null;
        var account = new PatientAccountIdentity(provider, SubjectHash(provider, subject));
        if (await access.IsAccountLockedAsync(account, ct)) return null;
        // Accounts linked with Google before self-registration can sign in without registering again.
        var create = register || (provider == PatientIdentityProvider.Google && await HasLinkedRecordAsync(account, ct));
        var now = clock.UtcNow;
        var session = new PortalSession(NewSecret(), now.AddDays(7));
        return await accounts.StartSessionAsync(account, Hash(session.Token), session.ExpiresAt, now, create, ct)
            ? session : null;
    }

    private static string SubjectHash(PatientIdentityProvider provider, string subject) =>
        provider == PatientIdentityProvider.Google ? GoogleHash(subject) : Hash("email:" + subject.Trim().ToLowerInvariant());

    private async Task<bool> IsEnabledAsync(PatientPortalIdentity identity, CancellationToken ct) =>
        await clinics.GetByIdAsync(identity.ClinicId, ct) is { IsActive: true } &&
        await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct) is not null &&
        !await access.IsLockedAsync(identity, ct);

    internal static string NewSecret() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    internal static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static string GoogleHash(string subject) => Hash("google:" + subject);
    private static bool SupportsAccount(PatientAccountIdentity account) =>
        account.Provider is PatientIdentityProvider.Google or PatientIdentityProvider.Email;

    internal static string? Normalize(string? code)
    {
        var trimmed = code?.Trim();
        return trimmed is { Length: 64 } && trimmed.All(Uri.IsHexDigit) ? trimmed.ToUpperInvariant() : null;
    }
}
