using DentalManagement.Domain.Financial;
using DentalManagement.Infrastructure.Persistence.Documents;

namespace DentalManagement.Infrastructure.Persistence.Mappings;

internal static class ExpenseDocumentMapper
{
    public static ExpenseDocument ToDocument(Expense expense) => new()
    {
        Id = expense.Id,
        ClinicId = expense.ClinicId,
        VoucherNumber = expense.VoucherNumber,
        Category = expense.Category.ToString(),
        Amount = expense.Amount,
        ExpenseDate = expense.ExpenseDate.ToUniversalTime(),
        Description = expense.Description,
        Reference = expense.Reference,
        Payee = expense.Payee,
        PaymentMethod = expense.PaymentMethod,
        CreatedBy = expense.CreatedBy,
        Status = expense.Status.ToString(),
        PaymentStatus = expense.PaymentStatus.ToString(),
        SourceType = expense.SourceType.ToString(),
        SourceId = expense.SourceId,
        SourceReference = expense.SourceReference,
        CreatedAt = expense.CreatedAt,
        UpdatedAt = expense.UpdatedAt
    };

    public static Expense ToDomain(ExpenseDocument doc)
    {
        var category = Enum.TryParse<ExpenseCategory>(doc.Category, true, out var c) ? c : ExpenseCategory.Other;
        var status = Enum.TryParse<ExpenseStatus>(doc.Status, true, out var s) ? s : ExpenseStatus.Active;
        var paymentStatus = !string.IsNullOrWhiteSpace(doc.PaymentStatus) &&
            Enum.TryParse<ExpensePaymentStatus>(doc.PaymentStatus, true, out var ps)
            ? ps
            : ExpensePaymentStatus.Paid;
        var sourceType = !string.IsNullOrWhiteSpace(doc.SourceType) &&
            Enum.TryParse<ExpenseSourceType>(doc.SourceType, true, out var st)
            ? st
            : ExpenseSourceType.Manual;

        return Expense.Rehydrate(
            doc.Id,
            doc.ClinicId,
            category,
            doc.Amount,
            doc.ExpenseDate,
            doc.Description,
            doc.Reference,
            doc.CreatedBy,
            status,
            doc.CreatedAt,
            doc.UpdatedAt,
            doc.VoucherNumber,
            doc.Payee,
            doc.PaymentMethod,
            paymentStatus,
            sourceType,
            doc.SourceId,
            doc.SourceReference);
    }
}
