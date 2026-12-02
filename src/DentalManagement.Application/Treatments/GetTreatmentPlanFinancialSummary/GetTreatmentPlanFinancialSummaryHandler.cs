using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Treatments.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.GetTreatmentPlanFinancialSummary;

public sealed class GetTreatmentPlanFinancialSummaryHandler
    : IQueryHandler<GetTreatmentPlanFinancialSummaryQuery, Result<TreatmentPlanFinancialSummaryDto>>
{
    private readonly ITreatmentPlanRepository _treatmentPlans;
    private readonly ITreatmentStepRepository _treatmentSteps;

    public GetTreatmentPlanFinancialSummaryHandler(
        ITreatmentPlanRepository treatmentPlans,
        ITreatmentStepRepository treatmentSteps)
    {
        _treatmentPlans = treatmentPlans;
        _treatmentSteps = treatmentSteps;
    }

    public async Task<Result<TreatmentPlanFinancialSummaryDto>> Handle(
        GetTreatmentPlanFinancialSummaryQuery query,
        CancellationToken cancellationToken)
    {
        var plan = await _treatmentPlans.GetByIdAsync(query.TreatmentPlanId, cancellationToken);
        if (plan is null)
        {
            return Result<TreatmentPlanFinancialSummaryDto>.Failure(
                "treatment_plan.not_found",
                "Không tìm thấy phác đồ điều trị.");
        }

        var steps = await _treatmentSteps.GetByTreatmentPlanIdAsync(plan.ClinicId, plan.Id, cancellationToken);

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

        var summary = new TreatmentPlanFinancialSummaryDto(
            plan.Id,
            plan.Name,
            plan.EstimatedCost,
            plan.TotalOriginalCost,
            plan.DiscountPromoId,
            plan.PromotionCode,
            plan.DiscountAmount,
            plan.FinalAmount,
            stepDtos);

        return Result<TreatmentPlanFinancialSummaryDto>.Success(summary);
    }
}
