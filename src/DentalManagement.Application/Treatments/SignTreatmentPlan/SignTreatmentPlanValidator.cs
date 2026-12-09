using FluentValidation;

namespace DentalManagement.Application.Treatments.SignTreatmentPlan;

public sealed class SignTreatmentPlanValidator : AbstractValidator<SignTreatmentPlanCommand>
{
    public SignTreatmentPlanValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty();
        RuleFor(x => x.PatientId).NotEmpty();
        RuleFor(x => x.PlanId).NotEmpty();
        RuleFor(x => x)
            .Must(x => !string.IsNullOrWhiteSpace(x.PatientSignatureBase64) || !string.IsNullOrWhiteSpace(x.DoctorSignatureBase64))
            .WithMessage("Cần cung cấp ít nhất chữ ký của bệnh nhân hoặc bác sĩ.");
    }
}
