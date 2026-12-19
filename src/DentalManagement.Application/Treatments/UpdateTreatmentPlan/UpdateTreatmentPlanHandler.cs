using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Treatments.Common;
using DentalManagement.Application.Treatments.CreateTreatmentPlan;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Treatments;

namespace DentalManagement.Application.Treatments.UpdateTreatmentPlan;

public sealed record UpdateTreatmentPlanCommand(Guid PlanId, CreateTreatmentPlanCommand Details);

public sealed record ChangeTreatmentPlanStatusCommand(
    Guid ClinicId, Guid PatientId, Guid PlanId, TreatmentPlanStatus Status);

public sealed class UpdateTreatmentPlanHandler(
    ITreatmentPlanRepository plans,
    IDoctorRepository doctors,
    IDiscountPromoRepository promotions,
    ITransactionRunner transactions)
    : ICommandHandler<UpdateTreatmentPlanCommand, Result<TreatmentPlanDto>>,
      ICommandHandler<ChangeTreatmentPlanStatusCommand, Result<TreatmentPlanDto>>
{
    public Task<Result<TreatmentPlanDto>> Handle(UpdateTreatmentPlanCommand command, CancellationToken cancellationToken) =>
        transactions.ExecuteAsync(async ct =>
        {
            var details = command.Details;
            var plan = await plans.GetByIdAsync(command.PlanId, ct);
            if (plan is null || plan.ClinicId != details.ClinicId || plan.PatientId != details.PatientId)
                return NotFound();

            if (details.DoctorId is { } doctorId)
            {
                var doctor = await doctors.GetByIdAsync(doctorId, ct);
                if (doctor is null || !doctor.IsAssignedTo(details.ClinicId))
                    return Result<TreatmentPlanDto>.Failure("doctor.not_found", "Không tìm thấy bác sĩ tại phòng khám.");
            }

            plan.UpdateDetails(details.Name, details.EstimatedCost, details.StartDate,
                details.EndDate, details.DoctorId, details.Notes, details.AssistantName);
            await plans.ReplaceAsync(plan, ct);
            return Result<TreatmentPlanDto>.Success(TreatmentPlanDto.FromDomain(plan));
        }, cancellationToken);

    public Task<Result<TreatmentPlanDto>> Handle(ChangeTreatmentPlanStatusCommand command, CancellationToken cancellationToken) =>
        transactions.ExecuteAsync(async ct =>
        {
            var plan = await plans.GetByIdAsync(command.PlanId, ct);
            if (plan is null || plan.ClinicId != command.ClinicId || plan.PatientId != command.PatientId)
                return NotFound();

            var hadPromotion = plan.DiscountPromoId.HasValue || !string.IsNullOrWhiteSpace(plan.PromotionCode);
            plan.ChangeStatus(command.Status);
            if (command.Status == TreatmentPlanStatus.Cancelled && hadPromotion)
            {
                await promotions.ReleaseAsync("TreatmentPlan", plan.Id, ct);
                plan.RemovePromotion();
            }
            await plans.ReplaceAsync(plan, ct);
            return Result<TreatmentPlanDto>.Success(TreatmentPlanDto.FromDomain(plan));
        }, cancellationToken);

    private static Result<TreatmentPlanDto> NotFound() =>
        Result<TreatmentPlanDto>.Failure("treatment_plan.not_found", "Không tìm thấy phác đồ điều trị của bệnh nhân.");
}
