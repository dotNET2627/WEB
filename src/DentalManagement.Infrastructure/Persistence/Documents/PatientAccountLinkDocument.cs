using DentalManagement.Application.Abstractions.Persistence;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class PatientAccountLinkDocument
{
    [BsonId] public Guid Id { get; init; }
    [BsonElement("accountSubjectHash")] public required string AccountSubjectHash { get; init; }
    [BsonElement("provider"), BsonRepresentation(BsonType.String)] public PatientIdentityProvider Provider { get; init; }
    [BsonElement("patientId")] public Guid PatientId { get; init; }
    [BsonElement("clinicId")] public Guid ClinicId { get; init; }
    [BsonElement("relationship"), BsonRepresentation(BsonType.String)] public PortalProfileRelationship Relationship { get; init; }
    [BsonElement("consentVersion")] public string? ConsentVersion { get; init; }
    [BsonElement("consentAt")] public DateTime? ConsentAt { get; init; }
    [BsonElement("createdAt")] public DateTime CreatedAt { get; init; }
    [BsonElement("createdBy")] public Guid? CreatedBy { get; init; }
    [BsonElement("verifiedAt")] public DateTime? VerifiedAt { get; init; }
    [BsonElement("verifiedBy")] public Guid? VerifiedBy { get; init; }
    [BsonElement("lastUsedAt")] public DateTime? LastUsedAt { get; init; }
}

/// <summary>Đánh dấu migration đã chạy, tránh backfill lặp lại.</summary>
public sealed class SchemaMigrationDocument
{
    [BsonId] public required string Id { get; init; }
    [BsonElement("appliedAt")] public DateTime AppliedAt { get; init; }
}
