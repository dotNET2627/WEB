using DentalManagement.Domain.Financial;
using FluentValidation;

namespace DentalManagement.Application.Expenses.UpdateExpense;

public sealed class UpdateExpenseValidator : AbstractValidator<UpdateExpenseCommand>
{
    public UpdateExpenseValidator()
    {
        RuleFor(x => x.Id).NotEqual(Guid.Empty).WithMessage("Id phiếu chi là bắt buộc.");
        RuleFor(x => x.ClinicId).NotEqual(Guid.Empty).WithMessage("ClinicId là bắt buộc.");
        RuleFor(x => x.Category).IsInEnum().WithMessage("Danh mục chi phí không hợp lệ.");
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Số tiền phiếu chi phải lớn hơn 0.");
        RuleFor(x => x.ExpenseDate).NotEqual(default(DateTimeOffset)).WithMessage("Ngày chi là bắt buộc.");
        RuleFor(x => x.Description).MaximumLength(500).When(x => x.Description != null);
        RuleFor(x => x.Reference).MaximumLength(100).When(x => x.Reference != null);
        RuleFor(x => x.Payee).MaximumLength(200).When(x => x.Payee != null);
        RuleFor(x => x.PaymentMethod)
            .Must(Expense.IsValidPaymentMethod)
            .WithMessage("Phương thức thanh toán không hợp lệ (Cash, Transfer, Card, Other).");
        RuleFor(x => x.PaymentStatus).IsInEnum().When(x => x.PaymentStatus.HasValue)
            .WithMessage("Trạng thái thanh toán không hợp lệ.");
    }
}
