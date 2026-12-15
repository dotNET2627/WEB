using DentalManagement.Domain.Financial;
using FluentValidation;

namespace DentalManagement.Application.Expenses.CreateExpense;

public sealed class CreateExpenseValidator : AbstractValidator<CreateExpenseCommand>
{
    public CreateExpenseValidator()
    {
        RuleFor(x => x.ClinicId).NotEqual(Guid.Empty).WithMessage("ClinicId is required.");
        RuleFor(x => x.Category).IsInEnum().WithMessage("Invalid expense category.");
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Amount must be greater than zero.");
        RuleFor(x => x.ExpenseDate).NotEqual(default(DateTimeOffset)).WithMessage("Expense date is required.");
        RuleFor(x => x.Description).MaximumLength(500).When(x => x.Description != null);
        RuleFor(x => x.Reference).MaximumLength(100).When(x => x.Reference != null);
    }
}