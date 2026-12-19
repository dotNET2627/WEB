using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.DeleteTreatmentPlan;

public sealed record DeleteTreatmentPlanCommand(Guid ClinicId, Guid PatientId, Guid PlanId, Guid ActorId);

public sealed class DeleteTreatmentPlanHandler(
    ITreatmentPlanRepository plans, IDiscountPromoRepository promotions, ITransactionRunner transactions, IAuditRepository audit, IClock clock)
    : ICommandHandler<DeleteTreatmentPlanCommand, Result>
{
    public Task<Result> Handle(DeleteTreatmentPlanCommand command, CancellationToken cancellationToken) =>
        transactions.ExecuteAsync(async ct =>
        {
            var plan = await plans.GetByIdAsync(command.PlanId, ct);
            if (plan is null || plan.ClinicId != command.ClinicId || plan.PatientId != command.PatientId)
                return Result.Failure("treatment_plan.not_found", "Không tìm thấy kế hoạch điều trị của bệnh nhân tại chi nhánh.");
            var hadPromotion = plan.DiscountPromoId.HasValue || !string.IsNullOrWhiteSpace(plan.PromotionCode);

            if (!await plans.DeleteWithStepsAsync(command.ClinicId, command.PatientId, command.PlanId, ct))
                return Result.Failure("treatment_plan.not_found", "Không tìm thấy kế hoạch điều trị của bệnh nhân tại chi nhánh.");
            if (hadPromotion)
                await promotions.ReleaseAsync("TreatmentPlan", plan.Id, ct);

            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, command.ActorId, null,
                "treatment_plan.delete", "treatment_plan", command.PlanId, null, null, null, command.ClinicId)
                { EntityName = plan.Name }, ct);
            return Result.Success();
        }, cancellationToken);
}
