using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Expenses.CancelExpense;

public sealed class CancelExpenseHandler : ICommandHandler<CancelExpenseCommand, Result>
{
    private readonly IExpenseRepository _expenses;

    public CancelExpenseHandler(IExpenseRepository expenses)
    {
        _expenses = expenses;
    }

    public async Task<Result> Handle(CancelExpenseCommand command, CancellationToken cancellationToken)
    {
        var expense = await _expenses.GetByIdAsync(command.Id, cancellationToken);

        if (expense is null)
            return Result.Failure("expense.not_found", "Không tìm thấy chi phí.");

        if (expense.ClinicId != command.ClinicId)
            return Result.Failure("expense.forbidden", "Không có quyền truy cập chi phí này.");

        var result = expense.Cancel();

        if (result.IsFailure)
            return result;

        await _expenses.ReplaceAsync(expense, cancellationToken);
        return Result.Success();
    }
}