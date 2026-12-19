namespace DentalManagement.Application.Abstractions.Persistence;

public sealed record PatientPortalIdentity(Guid PatientId, Guid ClinicId);

public sealed record PatientPortalLinkedAccount(PatientIdentityProvider Provider,
    PortalProfileRelationship Relationship, DateTimeOffset CreatedAt, DateTimeOffset? VerifiedAt,
    DateTimeOffset? LastUsedAt);

public sealed record PatientPortalAccessState(DateTimeOffset? InviteExpiresAt, DateTimeOffset? SessionExpiresAt,
    bool GoogleLinked = false, bool OtpLinked = false, bool MicrosoftLinked = false, bool EmailLinked = false,
    IReadOnlyList<PatientPortalLinkedAccount>? Accounts = null, DateTimeOffset? EmailApprovalUntil = null,
    bool IsLocked = false);

public interface IPatientPortalAccessRepository
{
    Task<PatientPortalAccessState?> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct);
    Task<bool> IsLockedAsync(PatientPortalIdentity identity, CancellationToken ct);
    Task<bool> IsAccountLockedAsync(PatientAccountIdentity account, CancellationToken ct);
    Task SetLockedAsync(PatientPortalIdentity identity, bool locked, Guid staffId, DateTimeOffset now, CancellationToken ct);
    Task<bool> ReserveLoginCodeAsync(PatientPortalIdentity identity, string? requiredApproval, string codeHash,
        DateTimeOffset now, CancellationToken ct);
    Task<bool> OpenRecordSessionAsync(PatientPortalIdentity identity, string? codeHash, string sessionHash,
        DateTimeOffset now, DateTimeOffset expiresAt, CancellationToken ct);
    Task IssueAsync(PatientPortalIdentity identity, string inviteHash, DateTimeOffset expiresAt, CancellationToken ct);
    Task ApproveEmailAsync(PatientPortalIdentity identity, string emailHash, DateTimeOffset until, CancellationToken ct);
    Task<PatientPortalIdentity?> IssueEmailCodeAsync(string emailHash, string inviteHash, DateTimeOffset now,
        DateTimeOffset expiresAt, CancellationToken ct);
    Task RevokeAsync(PatientPortalIdentity identity, CancellationToken ct);
    Task<PatientPortalIdentity?> RedeemAsync(string inviteHash, DateTimeOffset now, string sessionHash,
        DateTimeOffset sessionExpiresAt, DateTimeOffset? googleLinkUntil, DateTimeOffset? otpLinkUntil, CancellationToken ct);

    /// <summary>Tiêu thụ mã kích hoạt và trả hồ sơ tương ứng; không đụng tới liên kết tài khoản.</summary>
    Task<PatientPortalIdentity?> RedeemInvitationAsync(string inviteHash, DateTimeOffset now, CancellationToken ct);

    Task<PatientPortalIdentity?> FindLinkedAccountAsync(PatientAccountIdentity account, CancellationToken ct);
    Task<PatientPortalIdentity?> FindInvitationAsync(string inviteHash, DateTimeOffset now, CancellationToken ct);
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
