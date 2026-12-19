using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Promotions.Common;
using DentalManagement.Application.Promotions.Queries.ValidateDiscountPromo;
using DentalManagement.Domain.Treatments;

namespace DentalManagement.Application.Treatments.Common;

public static class TreatmentFinancialCalculator
{
    public static async Task SyncPlanFinancialsAsync(
        TreatmentPlan plan,
        ITreatmentStepRepository stepRepository,
        ITreatmentPlanRepository planRepository,
        IQueryHandler<ValidateDiscountPromoQuery, Domain.Common.Result<DiscountValidationResultDto>>? validatePromoHandler,
        CancellationToken cancellationToken,
        IDiscountPromoRepository? promoRepository = null)
    {
        var steps = await stepRepository.GetByTreatmentPlanIdAsync(plan.ClinicId, plan.Id, cancellationToken);
        var totalOriginalCost = steps.Sum(s => s.Cost);

        if (!string.IsNullOrWhiteSpace(plan.PromotionCode) && validatePromoHandler != null)
        {
            var serviceIds = steps.Where(s => s.ServiceId.HasValue).Select(s => s.ServiceId!.Value).Distinct().ToList();
            var validateQuery = new ValidateDiscountPromoQuery(
                plan.PromotionCode,
                totalOriginalCost,
                serviceIds,
                SourceType: "TreatmentPlan",
                SourceId: plan.Id);

            var validateResult = await validatePromoHandler.Handle(validateQuery, cancellationToken);
            if (validateResult.IsSuccess && validateResult.Value?.IsValid == true && validateResult.Value.Promo != null)
            {
                plan.RecalculateTotalCost(totalOriginalCost, validateResult.Value.DiscountAmount);
            }
            else
            {
                // Nếu đơn hàng không còn đủ điều kiện của voucher (ví dụ minOrderAmount) -> gỡ bỏ khuyến mãi
                if (promoRepository != null)
                    await promoRepository.ReleaseAsync("TreatmentPlan", plan.Id, cancellationToken);
                plan.RemovePromotion();
                plan.RecalculateTotalCost(totalOriginalCost, 0);
            }
        }
        else
        {
            plan.RecalculateTotalCost(totalOriginalCost, 0);
        }

        await planRepository.ReplaceAsync(plan, cancellationToken);
    }
}
