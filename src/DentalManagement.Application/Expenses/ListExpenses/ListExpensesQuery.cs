using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Expenses.ListExpenses;

public sealed record ListExpensesQuery(
    Guid ClinicId,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    ExpenseCategory? Category = null,
    ExpenseStatus? Status = null,
    ExpensePaymentStatus? PaymentStatus = null,
    ExpenseSourceType? SourceType = null,
    string? Search = null);
