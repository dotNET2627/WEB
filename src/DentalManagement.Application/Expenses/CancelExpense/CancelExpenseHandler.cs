using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using FluentValidation;

namespace DentalManagement.Application.Expenses.CancelExpense;

public sealed class CancelExpenseHandler : ICommandHandler<CancelExpenseCommand, Result>
{
    private readonly IExpenseRepository _expenses;
    private readonly IValidator<CancelExpenseCommand> _validator;

    public CancelExpenseHandler(
        IExpenseRepository expenses,
        IValidator<CancelExpenseCommand> validator)
    {
        _expenses = expenses;
        _validator = validator;
    }

    public async Task<Result> Handle(CancelExpenseCommand command, CancellationToken cancellationToken)
    {
        var validation = await _validator.ValidateAsync(command, cancellationToken);
        if (!validation.IsValid)
        {
            return Result.Failure(
                "expense.invalid",
                string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));
        }

        var expense = await _expenses.GetByIdAsync(command.Id, cancellationToken);

        if (expense is null)
            return Result.Failure("expense.not_found", "Không tìm thấy phiếu chi.");

        if (expense.ClinicId != command.ClinicId)
            return Result.Failure("expense.forbidden", "Không có quyền truy cập phiếu chi này.");

        var result = expense.Cancel();

        if (result.IsFailure)
            return result;

        await _expenses.ReplaceAsync(expense, cancellationToken);
        return Result.Success();
    }
}
