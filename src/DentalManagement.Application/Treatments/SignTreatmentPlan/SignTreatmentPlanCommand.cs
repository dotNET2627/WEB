using DentalManagement.Application.Common;

namespace DentalManagement.Application.Treatments.SignTreatmentPlan;

public sealed record SignTreatmentPlanCommand(
    Guid ClinicId,
    Guid PatientId,
    Guid PlanId,
    string? PatientSignatureBase64,
    string? DoctorSignatureBase64,
    string? ConsentNotes) : ICommand<Result<bool>>;
