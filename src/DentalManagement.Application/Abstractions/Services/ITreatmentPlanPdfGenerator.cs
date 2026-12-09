using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Patients;
using DentalManagement.Domain.Treatments;

namespace DentalManagement.Application.Abstractions.Services;

public sealed record TreatmentPlanPdfModel(
    Clinic? Clinic,
    Patient Patient,
    string? DoctorName,
    TreatmentPlan Plan,
    IReadOnlyList<TreatmentStep> Steps);

public interface ITreatmentPlanPdfGenerator
{
    byte[] Generate(TreatmentPlanPdfModel model);
}
