using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class PatientPortalAccessDocument
{
    [BsonId] public Guid PatientId { get; init; }
    [BsonElement("clinicId")] public Guid ClinicId { get; init; }
    [BsonElement("inviteHash")] public string? InviteHash { get; init; }
    [BsonElement("inviteExpiresAt")] public DateTime? InviteExpiresAt { get; init; }
    [BsonElement("approvedEmailHash")] public string? ApprovedEmailHash { get; init; }
    [BsonElement("emailApprovalUntil")] public DateTime? EmailApprovalUntil { get; init; }
    [BsonElement("emailSentAt")] public DateTime? EmailSentAt { get; init; }
    [BsonElement("loginCodeHash")] public string? LoginCodeHash { get; init; }
    [BsonElement("loginCodeSentAt")] public DateTime? LoginCodeSentAt { get; init; }
    [BsonElement("sessionHash")] public string? SessionHash { get; init; }
    [BsonElement("sessionExpiresAt")] public DateTime? SessionExpiresAt { get; init; }
    [BsonElement("googleSubjectHash")] public string? GoogleSubjectHash { get; init; }
    [BsonElement("emailSubjectHash")] public string? EmailSubjectHash { get; init; }
    [BsonElement("microsoftSubjectHash")] public string? MicrosoftSubjectHash { get; init; }
    [BsonElement("googleLinkUntil")] public DateTime? GoogleLinkUntil { get; init; }
    [BsonElement("otpPhoneHash")] public string? OtpPhoneHash { get; init; }
    [BsonElement("otpLinkUntil")] public DateTime? OtpLinkUntil { get; init; }
    [BsonElement("otpSession")] public bool OtpSession { get; init; }
    [BsonElement("lockedAt")] public DateTime? LockedAt { get; init; }
    [BsonElement("lockedBy")] public Guid? LockedBy { get; init; }
}

public sealed class PatientPortalGoogleChallengeDocument
{
    [BsonId] public required string NonceHash { get; init; }
    [BsonElement("expiresAt")] public DateTime ExpiresAt { get; init; }
}
