using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Expenses.ListExpenses;

public sealed record ListExpensesQuery(
    Guid ClinicId,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    ExpenseCategory? Category = null);