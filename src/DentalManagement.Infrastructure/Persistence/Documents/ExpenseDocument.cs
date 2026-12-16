using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class ExpenseDocument : MongoDocument
{
    [BsonElement("clinicId")]
    public Guid ClinicId { get; init; }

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

    [BsonElement("createdBy")]
    [BsonIgnoreIfNull]
    public Guid? CreatedBy { get; init; }

    [BsonElement("status")]
    public string Status { get; init; } = string.Empty;
}