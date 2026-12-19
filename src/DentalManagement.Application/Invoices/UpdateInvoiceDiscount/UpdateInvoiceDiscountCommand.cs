namespace DentalManagement.Application.Invoices.UpdateInvoiceDiscount;

public sealed record UpdateInvoiceDiscountCommand(
    Guid ClinicId,
    Guid InvoiceId,
    decimal DiscountAmount = 0m,
    decimal DiscountPercent = 0m,
    string? PromoCode = null);
