using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Promotions.Common;
using DentalManagement.Application.Promotions.Queries.ValidateDiscountPromo;
using DentalManagement.Application.Treatments.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.ApplyPromotion;

public sealed class ApplyPromotionToTreatmentPlanHandler
    : ICommandHandler<ApplyPromotionToTreatmentPlanCommand, Result<TreatmentPlanFinancialSummaryDto>>
{
    private readonly ITreatmentPlanRepository _treatmentPlans;
    private readonly ITreatmentStepRepository _treatmentSteps;
    private readonly IQueryHandler<ValidateDiscountPromoQuery, Result<DiscountValidationResultDto>> _validatePromoHandler;
    private readonly IDiscountPromoRepository _promotions;
    private readonly ITransactionRunner _transactionRunner;

    public ApplyPromotionToTreatmentPlanHandler(
        ITreatmentPlanRepository treatmentPlans,
        ITreatmentStepRepository treatmentSteps,
        IQueryHandler<ValidateDiscountPromoQuery, Result<DiscountValidationResultDto>> validatePromoHandler,
        IDiscountPromoRepository promotions,
        ITransactionRunner transactionRunner)
    {
        _treatmentPlans = treatmentPlans;
        _treatmentSteps = treatmentSteps;
        _validatePromoHandler = validatePromoHandler;
        _promotions = promotions;
        _transactionRunner = transactionRunner;
    }

    public async Task<Result<TreatmentPlanFinancialSummaryDto>> Handle(
        ApplyPromotionToTreatmentPlanCommand command,
        CancellationToken cancellationToken)
    {
        var plan = await _treatmentPlans.GetByIdAsync(command.TreatmentPlanId, cancellationToken);
        if (plan is null)
        {
            return Result<TreatmentPlanFinancialSummaryDto>.Failure(
                "treatment_plan.not_found",
                "Không tìm thấy phác đồ điều trị.");
        }

        var steps = await _treatmentSteps.GetByTreatmentPlanIdAsync(plan.ClinicId, plan.Id, cancellationToken);
        var totalOriginalCost = steps.Sum(s => s.Cost);
        var serviceIds = steps.Where(s => s.ServiceId.HasValue).Select(s => s.ServiceId!.Value).Distinct().ToList();

        // Kiểm tra và tính toán mức giảm giá thông qua ValidateDiscountPromoQuery
        var validateQuery = new ValidateDiscountPromoQuery(
            command.PromoCode,
            totalOriginalCost,
            serviceIds,
            SourceType: "TreatmentPlan",
            SourceId: plan.Id);

        var validateResult = await _validatePromoHandler.Handle(validateQuery, cancellationToken);
        if (validateResult.IsFailure || validateResult.Value?.IsValid != true || validateResult.Value.Promo is null)
        {
            var message = validateResult.Value?.Message ?? "Mã khuyến mãi không hợp lệ hoặc đã hết hạn.";
            return Result<TreatmentPlanFinancialSummaryDto>.Failure("promo.invalid", message);
        }

        var promo = validateResult.Value.Promo;
        var discountAmount = validateResult.Value.DiscountAmount;

        // Áp dụng khuyến mãi vào phác đồ, ghi nhận lượt dùng trong cùng transaction.
        plan.RecalculateTotalCost(totalOriginalCost, 0);
        plan.ApplyPromotion(promo.Code, promo.Id, discountAmount);

        var outcome = await _transactionRunner.ExecuteAsync(async ct =>
        {
            var domainPromo = await _promotions.GetByIdAsync(promo.Id, ct);
            if (domainPromo is null)
                return Result<TreatmentPlanFinancialSummaryDto>.Failure("promo.not_found", "Không tìm thấy mã khuyến mãi.");
            var redeemed = await _promotions.RedeemAsync(domainPromo, "TreatmentPlan", plan.Id, discountAmount, ct);
            if (!redeemed)
                return Result<TreatmentPlanFinancialSummaryDto>.Failure(
                    "promo.usage_exceeded", "Mã khuyến mãi đã hết lượt sử dụng.");
            await _treatmentPlans.ReplaceAsync(plan, ct);

            var steps = await _treatmentSteps.GetByTreatmentPlanIdAsync(plan.ClinicId, plan.Id, ct);
            var stepDtos = steps
                .OrderBy(s => s.OrderIndex)
                .ThenBy(s => s.CreatedAt)
                .Select(s => new TreatmentStepDto(
                    s.Id,
                    s.TreatmentPlanId,
                    s.ClinicId,
                    s.StepName,
                    s.ServiceId,
                    s.DoctorId,
                    s.ToothNumber,
                    s.Cost,
                    s.OrderIndex,
                    s.Status,
                    s.StartedAt,
                    s.CompletedAt,
                    s.Notes,
                    s.CreatedAt,
                    s.UpdatedAt))
                .ToList();

            return Result<TreatmentPlanFinancialSummaryDto>.Success(new TreatmentPlanFinancialSummaryDto(
                plan.Id,
                plan.Name,
                plan.EstimatedCost,
                plan.TotalOriginalCost,
                plan.DiscountPromoId,
                plan.PromotionCode,
                plan.DiscountAmount,
                plan.FinalAmount,
                stepDtos));
        }, cancellationToken);

        return outcome;
    }
}
