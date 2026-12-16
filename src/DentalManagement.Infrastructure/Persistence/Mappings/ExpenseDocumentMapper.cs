using DentalManagement.Domain.Financial;
using DentalManagement.Infrastructure.Persistence.Documents;

namespace DentalManagement.Infrastructure.Persistence.Mappings;

internal static class ExpenseDocumentMapper
{
    public static ExpenseDocument ToDocument(Expense expense) => new()
    {
        Id = expense.Id,
        ClinicId = expense.ClinicId,
        Category = expense.Category.ToString(),
        Amount = expense.Amount,
        ExpenseDate = expense.ExpenseDate,
        Description = expense.Description,
        Reference = expense.Reference,
        CreatedBy = expense.CreatedBy,
        Status = expense.Status.ToString(),
        CreatedAt = expense.CreatedAt,
        UpdatedAt = expense.UpdatedAt
    };

    public static Expense ToDomain(ExpenseDocument doc)
    {
        var category = Enum.TryParse<ExpenseCategory>(doc.Category, out var c) ? c : ExpenseCategory.Other;
        var status = Enum.TryParse<ExpenseStatus>(doc.Status, out var s) ? s : ExpenseStatus.Active;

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
            doc.UpdatedAt);
    }
}