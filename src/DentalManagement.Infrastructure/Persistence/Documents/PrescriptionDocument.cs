using DentalManagement.Domain.Prescriptions;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class PrescriptionDocument : MongoDocument
{
    [BsonElement("clinicId")]
    public Guid ClinicId { get; init; }

    [BsonElement("patientId")]
    public Guid PatientId { get; init; }

    [BsonElement("doctorId")]
    public Guid? DoctorId { get; init; }

    [BsonElement("createdBy"), BsonIgnoreIfNull]
    public Guid? CreatedBy { get; init; }

    [BsonElement("appointmentId")]
    public Guid? AppointmentId { get; init; }

    [BsonElement("treatmentProgressId"), BsonIgnoreIfNull]
    public Guid? TreatmentProgressId { get; init; }

    [BsonElement("header"), BsonIgnoreIfNull]
    public PrescriptionHeader? Header { get; init; }

    [BsonElement("status")]
    public string Status { get; init; } = string.Empty;

    [BsonElement("diagnosis")]
    public string Diagnosis { get; init; } = string.Empty;

    [BsonElement("notes")]
    public string? Notes { get; init; }

    [BsonElement("lines")]
    public IReadOnlyList<PrescriptionLineDocument> Lines { get; init; } = [];

    [BsonElement("issuedAt")]
    public DateTimeOffset? IssuedAt { get; init; }

    [BsonElement("dispensedAt")]
    public DateTimeOffset? DispensedAt { get; init; }

    [BsonElement("stockPosted")]
    public bool StockPosted { get; init; }

    [BsonElement("sharedIssueId"), BsonIgnoreIfNull]
    public Guid? SharedIssueId { get; init; }

    [BsonElement("dispensedBy")]
    public Guid? DispensedBy { get; init; }
}

public sealed record PrescriptionLineDocument(
    [property: BsonElement("inventoryItemId")] Guid? InventoryItemId,
    [property: BsonElement("name")] string Name,
    [property: BsonElement("unit")] string Unit,
    [property: BsonElement("quantity")] int Quantity,
    [property: BsonElement("dosage")] string Dosage,
    [property: BsonElement("instructions")] string? Instructions,
    [property: BsonElement("directions"), BsonIgnoreIfNull] PrescriptionDirections? Directions = null);
