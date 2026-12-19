using System.Text.Json.Serialization;

namespace DentalManagement.Application.Abstractions.Persistence;

// Keep persisted provider values stable so existing MongoDB documents remain readable.
// Microsoft is retained for legacy data only; its sign-in and sessions are disabled.
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum PatientIdentityProvider { Google = 0, Microsoft = 1, Email = 2 }

public sealed record PatientAccountIdentity(PatientIdentityProvider Provider, string SubjectHash);

public interface IPatientAccountRepository
{
    Task<bool> StartSessionAsync(PatientAccountIdentity account, string sessionHash, DateTimeOffset expiresAt,
        DateTimeOffset now, bool create, CancellationToken ct);
    Task<PatientAccountIdentity?> FindSessionAsync(string sessionHash, DateTimeOffset now, CancellationToken ct);
    Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct);
    Task<bool> TryBeginOnboardingAsync(PatientAccountIdentity account, DateTimeOffset now, TimeSpan lease,
        CancellationToken ct);
    Task RevokeSessionAsync(string sessionHash, CancellationToken ct);
}

public interface IPatientAccountLock
{
    Task<bool> IsAccountLockedAsync(PatientAccountIdentity account, CancellationToken ct);
}

public sealed record PatientCredential(string SubjectHash, string PasswordHash);

public interface IPatientCredentialRepository
{
    Task<bool> CreateAsync(PatientCredential credential, string fullName, DateTimeOffset now, CancellationToken ct);
    Task<PatientCredential?> FindAsync(string subjectHash, CancellationToken ct);
}
