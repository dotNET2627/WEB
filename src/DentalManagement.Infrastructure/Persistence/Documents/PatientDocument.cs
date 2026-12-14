using DentalManagement.Domain.Patients;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class PatientDocument : MongoDocument
{
    [BsonElement("isDeleted")]
    public bool IsDeleted { get; init; }

    /// <summary>Legacy. Chỉ dùng để rollback; contract phase sẽ xóa.</summary>
    [BsonElement("clinicId"), BsonIgnoreIfDefault]
    public Guid? ClinicId { get; init; }

    [BsonElement("patientCode")]
    public string? PatientCode { get; init; }

    [BsonElement("fullName")]
    public string FullName { get; init; } = string.Empty;

    [BsonElement("phoneNumber")]
    public string? PhoneNumber { get; init; }

    [BsonElement("email")]
    public string? Email { get; init; }

    [BsonElement("phoneNormalized")]
    public string? PhoneNormalized { get; init; }

    [BsonElement("dateOfBirth")]
    public DateOnly? DateOfBirth { get; init; }

    [BsonElement("source"), BsonRepresentation(BsonType.String)]
    public PatientSource Source { get; init; }

    [BsonElement("verificationStatus"), BsonRepresentation(BsonType.String)]
    public PatientVerificationStatus VerificationStatus { get; init; }

    [BsonElement("verifiedAt")]
    public DateTimeOffset? VerifiedAt { get; init; }

    [BsonElement("verifiedBy")]
    public Guid? VerifiedBy { get; init; }

    [BsonElement("clinics")]
    public IReadOnlyCollection<PatientClinicMembershipDocument> Clinics { get; init; } = [];

    [BsonElement("medicalHistory")]
    public IReadOnlyCollection<MedicalHistoryDocument> MedicalHistory { get; init; } = [];

    [BsonElement("teeth")]
    public IReadOnlyCollection<ToothConditionDocument> Teeth { get; init; } = [];
}

public sealed record PatientClinicMembershipDocument(
    [property: BsonElement("clinicId")] Guid ClinicId,
    [property: BsonElement("legacyPatientCode")] string? LegacyPatientCode,
    [property: BsonElement("firstVisitAt")] DateOnly? FirstVisitAt,
    [property: BsonElement("addedAt")] DateTimeOffset AddedAt)
{
    [BsonElement("primaryDoctorId"), BsonIgnoreIfNull]
    public Guid? PrimaryDoctorId { get; init; }
}

public sealed record MedicalHistoryDocument(
    string Type,
    string Name,
    string? Severity,
    string? Note,
    DateTimeOffset UpdatedAt);

/// <summary>Odontogram entry stored as a token string ("caries", "root_canal", ...).</summary>
public sealed record ToothConditionDocument(
    int ToothNumber,
    string Condition,
    IReadOnlyCollection<string> Surfaces,
    string? Note,
    DateTimeOffset UpdatedAt,
    string? UpdatedBy);
