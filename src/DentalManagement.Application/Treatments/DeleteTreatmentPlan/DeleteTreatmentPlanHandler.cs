using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.DeleteTreatmentPlan;

public sealed record DeleteTreatmentPlanCommand(Guid ClinicId, Guid PatientId, Guid PlanId, Guid ActorId);

public sealed class DeleteTreatmentPlanHandler(
    ITreatmentPlanRepository plans, ITransactionRunner transactions, IAuditRepository audit, IClock clock)
    : ICommandHandler<DeleteTreatmentPlanCommand, Result>
{
    public Task<Result> Handle(DeleteTreatmentPlanCommand command, CancellationToken cancellationToken) =>
        transactions.ExecuteAsync(async ct =>
        {
            if (!await plans.DeleteWithStepsAsync(command.ClinicId, command.PatientId, command.PlanId, ct))
                return Result.Failure("treatment_plan.not_found", "Không tìm thấy kế hoạch điều trị của bệnh nhân tại chi nhánh.");

            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, command.ActorId, null,
                "treatment_plan.delete", "treatment_plan", command.PlanId, null, null, null, command.ClinicId), ct);
            return Result.Success();
        }, cancellationToken);
}
