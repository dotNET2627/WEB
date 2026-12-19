using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Expenses.GetExpense;

public sealed class GetExpenseHandler : IQueryHandler<GetExpenseQuery, Result<ExpenseDto>>
{
    private readonly IExpenseRepository _expenses;
    private readonly IUserRepository _users;

    public GetExpenseHandler(IExpenseRepository expenses, IUserRepository users)
    {
        _expenses = expenses;
        _users = users;
    }

    public async Task<Result<ExpenseDto>> Handle(GetExpenseQuery query, CancellationToken cancellationToken)
    {
        var expense = await _expenses.GetByIdAsync(query.Id, cancellationToken);
        if (expense is null)
            return Result<ExpenseDto>.Failure("expense.not_found", "Không tìm thấy phiếu chi.");

        if (expense.ClinicId != query.ClinicId)
            return Result<ExpenseDto>.Failure("expense.forbidden", "Không có quyền truy cập phiếu chi này.");

        string? createdByName = null;
        if (expense.CreatedBy.HasValue)
        {
            var creator = await _users.GetByIdAsync(expense.CreatedBy.Value, cancellationToken);
            createdByName = creator?.FullName;
        }

        return Result<ExpenseDto>.Success(new ExpenseDto(
            expense.Id,
            expense.ClinicId,
            expense.VoucherNumber,
            expense.Category.ToString(),
            expense.Amount,
            expense.ExpenseDate,
            expense.Description,
            expense.Reference,
            expense.Payee,
            expense.PaymentMethod,
            expense.CreatedBy,
            createdByName,
            expense.Status.ToString(),
            expense.PaymentStatus.ToString(),
            expense.SourceType.ToString(),
            expense.SourceId,
            expense.SourceReference,
            expense.CreatedAt,
            expense.UpdatedAt));
    }
}
