using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed record BankTransferReceiptDocument(
    [property: BsonId] string Id,
    Guid ClinicId,
    string Reference,
    decimal Amount,
    string? Memo,
    DateTimeOffset? BankPaidAt,
    DateTimeOffset UpdatedAt,
    string Status,
    string? ReviewReason,
    Guid? InvoiceId,
    Guid? PaymentId);
