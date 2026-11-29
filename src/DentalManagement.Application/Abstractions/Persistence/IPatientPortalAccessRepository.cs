namespace DentalManagement.Application.Abstractions.Persistence;

public sealed record PatientPortalIdentity(Guid PatientId, Guid ClinicId);

public sealed record PatientPortalAccessState(DateTimeOffset? InviteExpiresAt, DateTimeOffset? SessionExpiresAt,
    bool GoogleLinked = false, bool OtpLinked = false);

public interface IPatientPortalAccessRepository
{
    Task<PatientPortalAccessState?> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct);
    Task IssueAsync(PatientPortalIdentity identity, string inviteHash, DateTimeOffset expiresAt, CancellationToken ct);
    Task RevokeAsync(PatientPortalIdentity identity, CancellationToken ct);
    Task<PatientPortalIdentity?> RedeemAsync(string inviteHash, DateTimeOffset now, string sessionHash,
        DateTimeOffset sessionExpiresAt, DateTimeOffset? googleLinkUntil, DateTimeOffset? otpLinkUntil, CancellationToken ct);
    Task<bool> LinkGoogleAsync(PatientPortalIdentity identity, string sessionHash, string subjectHash, DateTimeOffset now, CancellationToken ct);
    Task<PatientPortalIdentity?> StartGoogleSessionAsync(string subjectHash, string sessionHash, DateTimeOffset expiresAt, CancellationToken ct);
    Task StoreGoogleChallengeAsync(string nonceHash, DateTimeOffset expiresAt, CancellationToken ct);
    Task<bool> ConsumeGoogleChallengeAsync(string nonceHash, DateTimeOffset now, CancellationToken ct);
    Task<PatientPortalIdentity?> FindSessionAsync(string sessionHash, DateTimeOffset now, CancellationToken ct);
    Task RevokeSessionAsync(string sessionHash, CancellationToken ct);
    Task<PatientPortalIdentity?> FindOtpCandidateAsync(string sessionHash, DateTimeOffset now, CancellationToken ct);
    Task<PatientPortalIdentity?> FindOtpOwnerAsync(string phoneHash, CancellationToken ct);
    Task<bool> LinkOtpAsync(PatientPortalIdentity identity, string sessionHash, string phoneHash, DateTimeOffset now, CancellationToken ct);
    Task<bool> StartOtpSessionAsync(PatientPortalIdentity identity, string phoneHash, string sessionHash, DateTimeOffset expiresAt, CancellationToken ct);
    Task ClearOtpContactAsync(PatientPortalIdentity identity, CancellationToken ct);
}
