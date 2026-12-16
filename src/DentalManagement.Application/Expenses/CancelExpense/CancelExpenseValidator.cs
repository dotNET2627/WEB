using FluentValidation;

namespace DentalManagement.Application.Expenses.CancelExpense;

public sealed class CancelExpenseValidator : AbstractValidator<CancelExpenseCommand>
{
    public CancelExpenseValidator()
    {
        RuleFor(x => x.Id).NotEqual(Guid.Empty).WithMessage("Expense Id is required.");
        RuleFor(x => x.ClinicId).NotEqual(Guid.Empty).WithMessage("ClinicId is required.");
    }
}