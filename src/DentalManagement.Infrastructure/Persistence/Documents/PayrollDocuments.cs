using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class StaffSalaryDocument : MongoDocument
{
    [BsonElement("userId")]
    public Guid UserId { get; init; }

    [BsonElement("baseSalary")]
    public decimal BaseSalary { get; init; }

    [BsonElement("updatedBy")]
    [BsonIgnoreIfNull]
    public Guid? UpdatedBy { get; init; }
}

public sealed class StaffBonusDocument : MongoDocument
{
    [BsonElement("userId")]
    public Guid UserId { get; init; }

    [BsonElement("amount")]
    public decimal Amount { get; init; }

    [BsonElement("reason")]
    public string Reason { get; init; } = string.Empty;

    [BsonElement("awardedAt")]
    public DateTimeOffset AwardedAt { get; init; }

    [BsonElement("createdBy")]
    [BsonIgnoreIfNull]
    public Guid? CreatedBy { get; init; }
}
