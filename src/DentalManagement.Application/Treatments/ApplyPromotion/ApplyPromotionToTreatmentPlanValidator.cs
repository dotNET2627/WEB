using FluentValidation;

namespace DentalManagement.Application.Treatments.ApplyPromotion;

public sealed class ApplyPromotionToTreatmentPlanValidator : AbstractValidator<ApplyPromotionToTreatmentPlanCommand>
{
    public ApplyPromotionToTreatmentPlanValidator()
    {
        RuleFor(x => x.TreatmentPlanId)
            .NotEmpty().WithMessage("Mã phác đồ điều trị không được để trống.");

        RuleFor(x => x.PromoCode)
            .NotEmpty().WithMessage("Mã khuyến mãi không được để trống.")
            .MaximumLength(50).WithMessage("Mã khuyến mãi không được vượt quá 50 ký tự.");
    }
}
