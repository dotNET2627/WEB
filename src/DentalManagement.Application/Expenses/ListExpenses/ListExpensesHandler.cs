using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Expenses.ListExpenses;

public sealed class ListExpensesHandler
    : IQueryHandler<ListExpensesQuery, Result<IReadOnlyList<ExpenseSummaryDto>>>
{
    private readonly IExpenseRepository _expenses;

    public ListExpensesHandler(IExpenseRepository expenses)
    {
        _expenses = expenses;
    }

    public async Task<Result<IReadOnlyList<ExpenseSummaryDto>>> Handle(
        ListExpensesQuery query,
        CancellationToken cancellationToken)
    {
        var expenses = await _expenses.GetByClinicAsync(
            query.ClinicId,
            query.From,
            query.To,
            query.Category,
            cancellationToken);

        var summaries = expenses.Select(e => new ExpenseSummaryDto(
            e.Id,
            e.Category.ToString(),
            e.Amount,
            e.ExpenseDate,
            e.Description,
            e.Status.ToString())).ToList();

        return Result<IReadOnlyList<ExpenseSummaryDto>>.Success(summaries);
    }
}