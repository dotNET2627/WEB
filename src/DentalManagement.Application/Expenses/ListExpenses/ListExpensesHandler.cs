using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Expenses.ListExpenses;

public sealed class ListExpensesHandler
    : IQueryHandler<ListExpensesQuery, Result<IReadOnlyList<ExpenseSummaryDto>>>
{
    private readonly IExpenseRepository _expenses;
    private readonly IUserRepository _users;

    public ListExpensesHandler(IExpenseRepository expenses, IUserRepository users)
    {
        _expenses = expenses;
        _users = users;
    }

    public async Task<Result<IReadOnlyList<ExpenseSummaryDto>>> Handle(
        ListExpensesQuery query,
        CancellationToken cancellationToken)
    {
        if (query.From.HasValue && query.To.HasValue && query.From.Value > query.To.Value)
        {
            return Result<IReadOnlyList<ExpenseSummaryDto>>.Failure(
                "expense.invalid_range",
                "Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.");
        }

        var expenses = await _expenses.GetByClinicAsync(
            query.ClinicId,
            query.From,
            query.To,
            query.Category,
            cancellationToken);

        IEnumerable<Domain.Financial.Expense> filtered = expenses;
        if (query.Status.HasValue)
            filtered = filtered.Where(e => e.Status == query.Status.Value);
        if (query.PaymentStatus.HasValue)
            filtered = filtered.Where(e => e.PaymentStatus == query.PaymentStatus.Value);
        if (query.SourceType.HasValue)
            filtered = filtered.Where(e => e.SourceType == query.SourceType.Value);

        var search = query.Search?.Trim();
        if (!string.IsNullOrWhiteSpace(search))
        {
            filtered = filtered.Where(e =>
                e.VoucherNumber.Contains(search, StringComparison.OrdinalIgnoreCase) ||
                (e.Description?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false) ||
                (e.Payee?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false) ||
                (e.Reference?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false) ||
                (e.SourceReference?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false));
        }

        var list = filtered.ToList();
        var userIds = list.Where(e => e.CreatedBy.HasValue).Select(e => e.CreatedBy!.Value).Distinct().ToList();
        var userMap = userIds.Count > 0
            ? (await _users.GetByIdsAsync(userIds, cancellationToken)).ToDictionary(u => u.Id, u => u.FullName)
            : new Dictionary<Guid, string>();

        var summaries = list.Select(e => new ExpenseSummaryDto(
            e.Id,
            e.VoucherNumber,
            e.Category.ToString(),
            e.Amount,
            e.ExpenseDate,
            e.Description,
            e.Reference,
            e.Payee,
            e.PaymentMethod,
            e.CreatedBy,
            e.CreatedBy.HasValue && userMap.TryGetValue(e.CreatedBy.Value, out var name) ? name : null,
            e.Status.ToString(),
            e.PaymentStatus.ToString(),
            e.SourceType.ToString(),
            e.SourceId,
            e.SourceReference,
            e.CreatedAt,
            e.UpdatedAt)).ToList();

        return Result<IReadOnlyList<ExpenseSummaryDto>>.Success(summaries);
    }
}
