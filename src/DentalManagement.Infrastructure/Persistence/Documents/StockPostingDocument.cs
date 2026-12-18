using DentalManagement.Domain.Inventory;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class StockPostingDocument : MongoDocument
{
    [BsonElement("clinicId")] public Guid ClinicId { get; init; }
    [BsonElement("clinicName")] public string ClinicName { get; init; } = "";
    [BsonElement("kind"), BsonRepresentation(BsonType.String)] public StockDocumentKind Kind { get; init; }
    [BsonElement("status"), BsonRepresentation(BsonType.String)] public StockDocumentStatus Status { get; init; }
    [BsonElement("issuePurpose"), BsonRepresentation(BsonType.String)] public StockIssuePurpose? IssuePurpose { get; init; }
    [BsonElement("destinationClinicId")] public Guid? DestinationClinicId { get; init; }
    [BsonElement("destinationClinicName")] public string? DestinationClinicName { get; init; }
    [BsonElement("supplierId")] public Guid? SupplierId { get; init; }
    [BsonElement("supplierName")] public string? SupplierName { get; init; }
    [BsonElement("externalReference")] public string? ExternalReference { get; init; }
    [BsonElement("postingDate")] public DateOnly? PostingDate { get; init; }
    [BsonElement("paid")] public bool? Paid { get; init; }
    [BsonElement("imageDataUrl"), BsonIgnoreIfNull] public string? ImageDataUrl { get; init; }
    [BsonElement("patientId")] public Guid? PatientId { get; init; }
    [BsonElement("patientName")] public string? PatientName { get; init; }
    [BsonElement("note")] public string? Note { get; init; }
    [BsonElement("createdBy")] public Guid CreatedBy { get; init; }
    [BsonElement("closedBy")] public Guid? ClosedBy { get; init; }
    [BsonElement("closedAt")] public DateTimeOffset? ClosedAt { get; init; }
    [BsonElement("closeReason")] public string? CloseReason { get; init; }
    [BsonElement("fingerprint")] public string Fingerprint { get; init; } = "";
    [BsonElement("lines")] public IReadOnlyList<StockPostingLine> Lines { get; init; } = [];
}

public sealed record StockPostingLine(
    [property: BsonElement("itemId")] Guid ItemId,
    [property: BsonElement("itemCode")] string ItemCode,
    [property: BsonElement("itemName")] string ItemName,
    [property: BsonElement("unit")] string Unit,
    [property: BsonElement("batchId")] Guid BatchId,
    [property: BsonElement("batchNumber")] string BatchNumber,
    [property: BsonElement("expirationDate")] DateOnly ExpirationDate,
    [property: BsonElement("quantity")] int Quantity,
    [property: BsonElement("unitCost")] decimal UnitCost,
    [property: BsonElement("previousQuantity")] int? PreviousQuantity,
    [property: BsonElement("destinationItemId")] Guid? DestinationItemId,
    [property: BsonElement("destinationBatchId")] Guid? DestinationBatchId,
    [property: BsonElement("isMedicine"), BsonIgnoreIfNull] bool? IsMedicine = null,
    [property: BsonElement("prescriptionId"), BsonIgnoreIfNull] Guid? PrescriptionId = null);

public sealed class SupplierDocument : MongoDocument
{
    [BsonElement("clinicId")] public Guid ClinicId { get; init; }
    [BsonElement("name")] public string Name { get; init; } = "";
    [BsonElement("nameKey")] public string NameKey { get; init; } = "";
    [BsonElement("phone")] public string? Phone { get; init; }
    [BsonElement("email")] public string? Email { get; init; }
    [BsonElement("address")] public string? Address { get; init; }
    [BsonElement("note")] public string? Note { get; init; }
    [BsonElement("isActive")] public bool IsActive { get; init; }
}
