namespace DentalManagement.Domain.Billing;

public sealed record BankTransferReceipt(
    string Id,
    Guid ClinicId,
    string Reference,
    decimal Amount,
    string? Memo,
    DateTimeOffset? BankPaidAt,
    DateTimeOffset UpdatedAt,
    string Status,
    string? ReviewReason = null,
    Guid? InvoiceId = null,
    Guid? PaymentId = null)
{
    public const string Manual = "Manual";
    public const string Applied = "Applied";
    public const string Matched = "Matched";
    public const string NeedsReview = "NeedsReview";
}
