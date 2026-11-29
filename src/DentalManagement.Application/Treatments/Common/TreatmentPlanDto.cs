using DentalManagement.Domain.Treatments;

namespace DentalManagement.Application.Treatments.Common;

public sealed record TreatmentPlanDto(
    Guid Id,
    Guid PatientId,
    Guid ClinicId,
    Guid? DoctorId,
    string Name,
    decimal EstimatedCost,
    DateTimeOffset StartDate,
    DateTimeOffset? EndDate,
    TreatmentPlanStatus Status,
    string? Notes,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt)
{
    public static TreatmentPlanDto FromDomain(TreatmentPlan plan) => new(
        plan.Id, plan.PatientId, plan.ClinicId, plan.DoctorId, plan.Name, plan.EstimatedCost,
        plan.StartDate, plan.EndDate, plan.Status, plan.Notes, plan.CreatedAt, plan.UpdatedAt);
}
