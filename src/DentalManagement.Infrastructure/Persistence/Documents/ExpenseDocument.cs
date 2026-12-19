using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

[BsonIgnoreExtraElements]
public sealed class ExpenseDocument : MongoDocument
{
    [BsonElement("clinicId")]
    public Guid ClinicId { get; init; }

    [BsonElement("voucherNumber")]
    [BsonIgnoreIfNull]
    public string? VoucherNumber { get; init; }

    [BsonElement("category")]
    public string Category { get; init; } = string.Empty;

    [BsonElement("amount")]
    public decimal Amount { get; init; }

    [BsonElement("expenseDate")]
    public DateTimeOffset ExpenseDate { get; init; }

    [BsonElement("description")]
    [BsonIgnoreIfNull]
    public string? Description { get; init; }

    [BsonElement("reference")]
    [BsonIgnoreIfNull]
    public string? Reference { get; init; }

    [BsonElement("payee")]
    [BsonIgnoreIfNull]
    public string? Payee { get; init; }

    [BsonElement("paymentMethod")]
    [BsonIgnoreIfNull]
    public string? PaymentMethod { get; init; }

    [BsonElement("createdBy")]
    [BsonIgnoreIfNull]
    public Guid? CreatedBy { get; init; }

    [BsonElement("status")]
    public string Status { get; init; } = string.Empty;

    [BsonElement("paymentStatus")]
    [BsonIgnoreIfNull]
    public string? PaymentStatus { get; init; }

    [BsonElement("sourceType")]
    [BsonIgnoreIfNull]
    public string? SourceType { get; init; }

    [BsonElement("sourceId")]
    [BsonIgnoreIfNull]
    public Guid? SourceId { get; init; }

    [BsonElement("sourceReference")]
    [BsonIgnoreIfNull]
    public string? SourceReference { get; init; }
}
