using DentalManagement.Application.Common;
using FluentValidation;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.SignTreatmentPlan;

public sealed record SignTreatmentPlanCommand(
    Guid ClinicId,
    Guid PatientId,
    Guid PlanId,
    string? PatientSignatureBase64,
    string? DoctorSignatureBase64,
    string? ConsentNotes) : ICommand;

public interface ICommand;

public sealed class SignTreatmentPlanCommandValidator : AbstractValidator<SignTreatmentPlanCommand>
{
    public SignTreatmentPlanCommandValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty();
        RuleFor(x => x.PatientId).NotEmpty();
        RuleFor(x => x.PlanId).NotEmpty();
    }
}