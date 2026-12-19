using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;
using FluentValidation;

namespace DentalManagement.Application.Expenses.CreateExpense;

public sealed class CreateExpenseHandler : ICommandHandler<CreateExpenseCommand, Result<Guid>>
{
    private readonly IExpenseRepository _expenses;
    private readonly IValidator<CreateExpenseCommand> _validator;

    public CreateExpenseHandler(
        IExpenseRepository expenses,
        IValidator<CreateExpenseCommand> validator)
    {
        _expenses = expenses;
        _validator = validator;
    }

    public async Task<Result<Guid>> Handle(CreateExpenseCommand command, CancellationToken cancellationToken)
    {
        var validation = await _validator.ValidateAsync(command, cancellationToken);
        if (!validation.IsValid)
        {
            return Result<Guid>.Failure(
                "expense.invalid",
                string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));
        }

        var voucherNumber = await _expenses.GenerateNextVoucherNumberAsync(
            command.ClinicId,
            command.ExpenseDate,
            cancellationToken);

        var expense = new Expense(
            Guid.NewGuid(),
            command.ClinicId,
            command.Category,
            command.Amount,
            command.ExpenseDate,
            command.Description,
            command.Reference,
            command.CreatedBy,
            voucherNumber,
            command.Payee,
            command.PaymentMethod,
            command.PaymentStatus,
            ExpenseSourceType.Manual);

        await _expenses.AddAsync(expense, cancellationToken);
        return Result<Guid>.Success(expense.Id);
    }
}
