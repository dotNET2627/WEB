using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Expenses.CreateExpense;

public sealed class CreateExpenseHandler : ICommandHandler<CreateExpenseCommand, Result<Guid>>
{
    private readonly IExpenseRepository _expenses;

    public CreateExpenseHandler(IExpenseRepository expenses)
    {
        _expenses = expenses;
    }

    public async Task<Result<Guid>> Handle(CreateExpenseCommand command, CancellationToken cancellationToken)
    {
        var expense = new Expense(
            Guid.NewGuid(),
            command.ClinicId,
            command.Category,
            command.Amount,
            command.ExpenseDate,
            command.Description,
            command.Reference,
            command.CreatedBy);

        await _expenses.AddAsync(expense, cancellationToken);
        return Result<Guid>.Success(expense.Id);
    }
}