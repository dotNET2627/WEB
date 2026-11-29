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
    IPatientPortalAccessRepository access, IPatientRepository patients, IClinicRepository clinics,
    IAuditRepository audit, ITransactionRunner transactions, IClock clock)
{
    public async Task<Result<PatientPortalAccessState>> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        if (await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct) is null)
            return Result<PatientPortalAccessState>.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");
        var state = await access.GetStateAsync(identity, ct);
        return Result<PatientPortalAccessState>.Success(state ?? new(null, null));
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

    public Task<Result> RevokeAsync(PatientPortalIdentity identity, Guid staffId, string? ip, CancellationToken ct) =>
        transactions.ExecuteAsync(async token =>
        {
            if (await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, token) is null)
                return Result.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");

            await access.RevokeAsync(identity, token);
            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, staffId, ip, "portal.revoke", "patient",
                identity.PatientId, null, null, null, identity.ClinicId), token);
            return Result.Success();
        }, ct);

    public async Task<PortalSession?> RedeemAsync(string? code, CancellationToken ct, bool allowGoogleLink = false, bool allowOtpLink = false)
    {
        if (Normalize(code) is not { } secret) return null;
        var now = clock.UtcNow;
        var session = new PortalSession(NewSecret(), now.AddDays(7));
        var identity = await access.RedeemAsync(Hash(secret), now, Hash(session.Token), session.ExpiresAt,
            allowGoogleLink ? now.AddMinutes(10) : null, allowOtpLink ? now.AddMinutes(10) : null, ct);
        if (identity is not null && await IsEnabledAsync(identity, ct)) return session;
        return null;
    }

    public async Task<PatientPortalIdentity?> AuthenticateAsync(string? token, CancellationToken ct)
    {
        if (Normalize(token) is not { } secret) return null;
        var identity = await access.FindSessionAsync(Hash(secret), clock.UtcNow, ct);
        return identity is not null && await IsEnabledAsync(identity, ct) ? identity : null;
    }

    public Task LogoutAsync(string? token, CancellationToken ct) =>
        Normalize(token) is { } secret ? access.RevokeSessionAsync(Hash(secret), ct) : Task.CompletedTask;

    public async Task<string> CreateGoogleChallengeAsync(CancellationToken ct)
    {
        var nonce = NewSecret();
        await access.StoreGoogleChallengeAsync(Hash(nonce), clock.UtcNow.AddMinutes(5), ct);
        return nonce;
    }

    public Task<bool> ConsumeGoogleChallengeAsync(string? nonce, CancellationToken ct) =>
        Normalize(nonce) is { } secret
            ? access.ConsumeGoogleChallengeAsync(Hash(secret), clock.UtcNow, ct)
            : Task.FromResult(false);

    public async Task<bool> LinkGoogleAsync(string? token, string subject, string? ip, CancellationToken ct)
    {
        if (Normalize(token) is not { } secret || await AuthenticateAsync(token, ct) is not { } identity)
            return false;

        try
        {
            return await transactions.ExecuteAsync(async cancellationToken =>
            {
                var now = clock.UtcNow;
                if (!await access.LinkGoogleAsync(identity, Hash(secret), GoogleHash(subject), now, cancellationToken))
                    return false;
                await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip, "portal.google_link", "patient",
                    identity.PatientId, null, null, null, identity.ClinicId), cancellationToken);
                return true;
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            return false;
        }
    }

    public async Task<PortalSession?> SignInWithGoogleAsync(string subject, CancellationToken ct)
    {
        var session = new PortalSession(NewSecret(), clock.UtcNow.AddDays(7));
        var identity = await access.StartGoogleSessionAsync(GoogleHash(subject), Hash(session.Token), session.ExpiresAt, ct);
        return identity is not null && await IsEnabledAsync(identity, ct) ? session : null;
    }

    private async Task<bool> IsEnabledAsync(PatientPortalIdentity identity, CancellationToken ct) =>
        await clinics.GetByIdAsync(identity.ClinicId, ct) is { IsActive: true } &&
        await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct) is not null;

    internal static string NewSecret() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    internal static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static string GoogleHash(string subject) => Hash("google:" + subject);

    internal static string? Normalize(string? code)
    {
        var trimmed = code?.Trim();
        return trimmed is { Length: 64 } && trimmed.All(Uri.IsHexDigit) ? trimmed.ToUpperInvariant() : null;
    }
}
