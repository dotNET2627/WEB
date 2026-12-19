using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Treatments.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.RemovePromotion;

public sealed class RemovePromotionFromTreatmentPlanHandler
    : ICommandHandler<RemovePromotionFromTreatmentPlanCommand, Result<TreatmentPlanFinancialSummaryDto>>
{
    private readonly ITreatmentPlanRepository _treatmentPlans;
    private readonly ITreatmentStepRepository _treatmentSteps;
    private readonly IDiscountPromoRepository _promotions;
    private readonly ITransactionRunner _transactionRunner;

    public RemovePromotionFromTreatmentPlanHandler(
        ITreatmentPlanRepository treatmentPlans,
        ITreatmentStepRepository treatmentSteps,
        IDiscountPromoRepository promotions,
        ITransactionRunner transactionRunner)
    {
        _treatmentPlans = treatmentPlans;
        _treatmentSteps = treatmentSteps;
        _promotions = promotions;
        _transactionRunner = transactionRunner;
    }

    public async Task<Result<TreatmentPlanFinancialSummaryDto>> Handle(
        RemovePromotionFromTreatmentPlanCommand command,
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
        var hadPromotion = !string.IsNullOrWhiteSpace(plan.PromotionCode) || plan.DiscountPromoId.HasValue;

        plan.RecalculateTotalCost(totalOriginalCost, 0);
        plan.RemovePromotion();

        var outcome = await _transactionRunner.ExecuteAsync(async ct =>
        {
            if (hadPromotion)
                await _promotions.ReleaseAsync("TreatmentPlan", plan.Id, ct);
            await _treatmentPlans.ReplaceAsync(plan, ct);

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
