using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class StaffSalaryHistoryDocument : MongoDocument
{
    [BsonElement("userId")]
    public Guid UserId { get; init; }

    [BsonElement("baseSalary")]
    public decimal BaseSalary { get; init; }

    [BsonElement("effectiveFrom")]
    public DateOnly EffectiveFrom { get; init; }

    [BsonElement("effectiveTo")]
    [BsonIgnoreIfNull]
    public DateOnly? EffectiveTo { get; init; }

    [BsonElement("note")]
    [BsonIgnoreIfNull]
    public string? Note { get; init; }

    [BsonElement("createdBy")]
    [BsonIgnoreIfNull]
    public Guid? CreatedBy { get; init; }

    [BsonElement("updatedBy")]
    [BsonIgnoreIfNull]
    public Guid? UpdatedBy { get; init; }
}

public sealed class StaffBonusDocument : MongoDocument
{
    [BsonElement("userId")]
    public Guid UserId { get; init; }

    [BsonElement("period")]
    public string Period { get; init; } = string.Empty;

    [BsonElement("amount")]
    public decimal Amount { get; init; }

    [BsonElement("category")]
    public string Category { get; init; } = string.Empty;

    [BsonElement("reason")]
    public string Reason { get; init; } = string.Empty;

    [BsonElement("awardedAt")]
    public DateOnly AwardedAt { get; init; }

    [BsonElement("status")]
    public string Status { get; init; } = string.Empty;

    [BsonElement("createdBy")]
    [BsonIgnoreIfNull]
    public Guid? CreatedBy { get; init; }

    [BsonElement("approvedBy")]
    [BsonIgnoreIfNull]
    public Guid? ApprovedBy { get; init; }

    [BsonElement("approvedAt")]
    [BsonIgnoreIfNull]
    public DateTimeOffset? ApprovedAt { get; init; }

    [BsonElement("paidBy")]
    [BsonIgnoreIfNull]
    public Guid? PaidBy { get; init; }

    [BsonElement("paidAt")]
    [BsonIgnoreIfNull]
    public DateTimeOffset? PaidAt { get; init; }

    [BsonElement("voidReason")]
    [BsonIgnoreIfNull]
    public string? VoidReason { get; init; }

    [BsonElement("voidedBy")]
    [BsonIgnoreIfNull]
    public Guid? VoidedBy { get; init; }

    [BsonElement("voidedAt")]
    [BsonIgnoreIfNull]
    public DateTimeOffset? VoidedAt { get; init; }
}

public sealed class PayrollPeriodDocument
{
    [BsonId]
    public string Period { get; init; } = string.Empty;

    [BsonElement("status")]
    public string Status { get; init; } = string.Empty;

    [BsonElement("totalSalary")]
    public decimal TotalSalary { get; init; }

    [BsonElement("totalBonus")]
    public decimal TotalBonus { get; init; }

    [BsonElement("totalNetPay")]
    public decimal TotalNetPay { get; init; }

    [BsonElement("itemCount")]
    public int ItemCount { get; init; }

    [BsonElement("generatedAt")]
    [BsonIgnoreIfNull]
    public DateTimeOffset? GeneratedAt { get; init; }

    [BsonElement("generatedBy")]
    [BsonIgnoreIfNull]
    public Guid? GeneratedBy { get; init; }

    [BsonElement("lockedAt")]
    [BsonIgnoreIfNull]
    public DateTimeOffset? LockedAt { get; init; }

    [BsonElement("lockedBy")]
    [BsonIgnoreIfNull]
    public Guid? LockedBy { get; init; }

    [BsonElement("paidAt")]
    [BsonIgnoreIfNull]
    public DateTimeOffset? PaidAt { get; init; }

    [BsonElement("paidBy")]
    [BsonIgnoreIfNull]
    public Guid? PaidBy { get; init; }

    [BsonElement("createdAt")]
    public DateTimeOffset CreatedAt { get; init; }

    [BsonElement("updatedAt")]
    public DateTimeOffset UpdatedAt { get; init; }
}

public sealed class PayrollItemDocument
{
    [BsonId]
    [BsonGuidRepresentation(GuidRepresentation.Standard)]
    public Guid Id { get; init; }

    [BsonElement("period")]
    public string Period { get; init; } = string.Empty;

    [BsonElement("userId")]
    public Guid UserId { get; init; }

    [BsonElement("fullName")]
    public string FullName { get; init; } = string.Empty;

    [BsonElement("email")]
    public string Email { get; init; } = string.Empty;

    [BsonElement("baseSalary")]
    public decimal BaseSalary { get; init; }

    [BsonElement("totalBonus")]
    public decimal TotalBonus { get; init; }

    [BsonElement("netPay")]
    public decimal NetPay { get; init; }

    [BsonElement("items")]
    public IReadOnlyList<PayrollItemBonusDocument> Items { get; init; } = [];

    [BsonElement("computedAt")]
    public DateTimeOffset ComputedAt { get; init; }
}

public sealed class PayrollItemBonusDocument
{
    [BsonElement("bonusId")]
    public Guid BonusId { get; init; }

    [BsonElement("amount")]
    public decimal Amount { get; init; }

    [BsonElement("category")]
    public string Category { get; init; } = string.Empty;

    [BsonElement("reason")]
    public string Reason { get; init; } = string.Empty;

    [BsonElement("awardedAt")]
    public DateOnly AwardedAt { get; init; }
}
