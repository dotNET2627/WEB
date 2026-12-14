using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class TreatmentPlanDocument : MongoDocument
{
    [BsonElement("patientId")]
    public Guid PatientId { get; init; }

    [BsonElement("clinicId")]
    public Guid ClinicId { get; init; }

    [BsonElement("doctorId")]
    public Guid? DoctorId { get; init; }

    [BsonElement("assistantName"), BsonIgnoreIfNull]
    public string? AssistantName { get; init; }

    [BsonElement("name")]
    public string Name { get; init; } = string.Empty;

    [BsonElement("estimatedCost")]
    public decimal EstimatedCost { get; init; }

    [BsonElement("startDate")]
    public DateTimeOffset StartDate { get; init; }

    [BsonElement("endDate")]
    public DateTimeOffset? EndDate { get; init; }

    [BsonElement("status")]
    public string Status { get; init; } = string.Empty;

    [BsonElement("notes")]
    public string? Notes { get; init; }

    [BsonElement("totalOriginalCost")]
    public decimal TotalOriginalCost { get; init; }

    [BsonElement("discountPromoId")]
    public Guid? DiscountPromoId { get; init; }

    [BsonElement("promotionCode")]
    public string? PromotionCode { get; init; }

    [BsonElement("discountAmount")]
    public decimal DiscountAmount { get; init; }

    [BsonElement("finalAmount")]
    public decimal FinalAmount { get; init; }

    [BsonElement("patientSignatureBase64")]
    public string? PatientSignatureBase64 { get; init; }

    [BsonElement("patientSignedAt")]
    public DateTimeOffset? PatientSignedAt { get; init; }

    [BsonElement("doctorSignatureBase64")]
    public string? DoctorSignatureBase64 { get; init; }

    [BsonElement("doctorSignedAt")]
    public DateTimeOffset? DoctorSignedAt { get; init; }

    [BsonElement("consentNotes")]
    public string? ConsentNotes { get; init; }
}
