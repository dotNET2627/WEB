
namespace DentalManagement.Application.Abstractions.Persistence;

public enum PatientIdentityProvider { Google, Microsoft, Email }

public sealed record PatientAccountIdentity(PatientIdentityProvider Provider, string SubjectHash);

public interface IPatientAccountRepository
{
    Task<bool> StartSessionAsync(PatientAccountIdentity account, string sessionHash, DateTimeOffset expiresAt,
        DateTimeOffset now, bool create, CancellationToken ct);
    Task<PatientAccountIdentity?> FindSessionAsync(string sessionHash, DateTimeOffset now, CancellationToken ct);
    Task RevokeSessionAsync(string sessionHash, CancellationToken ct);
}

public sealed record PatientCredential(string SubjectHash, string PasswordHash);

public interface IPatientCredentialRepository
{
    Task<bool> CreateAsync(PatientCredential credential, string fullName, DateTimeOffset now, CancellationToken ct);
    Task<PatientCredential?> FindAsync(string subjectHash, CancellationToken ct);
}
