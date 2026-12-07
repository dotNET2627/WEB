using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.SignTreatmentPlan;

public sealed class SignTreatmentPlanHandler(
    ITreatmentPlanRepository treatmentPlanRepository) : ICommandHandler<SignTreatmentPlanCommand, Result<bool>>
{
    public async Task<Result<bool>> Handle(SignTreatmentPlanCommand command, CancellationToken cancellationToken)
    {
        var plan = await treatmentPlanRepository.GetByIdAsync(command.PlanId, cancellationToken);
        if (plan is null || plan.ClinicId != command.ClinicId || plan.PatientId != command.PatientId)
        {
            return Result<bool>.Failure(new Error("treatment_plan.not_found", "Không tìm thấy phác đồ điều trị."));
        }

        var now = DateTimeOffset.UtcNow;

        if (!string.IsNullOrWhiteSpace(command.PatientSignatureBase64))
        {
            plan.SignByPatient(command.PatientSignatureBase64, now, command.ConsentNotes);
        }

        if (!string.IsNullOrWhiteSpace(command.DoctorSignatureBase64))
        {
            plan.SignByDoctor(command.DoctorSignatureBase64, now);
        }

        await treatmentPlanRepository.ReplaceAsync(plan, cancellationToken);
        return Result<bool>.Success(true);
    }
}
