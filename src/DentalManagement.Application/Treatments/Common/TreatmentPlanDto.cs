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
    decimal TotalOriginalCost,
    Guid? DiscountPromoId,
    string? PromotionCode,
    decimal DiscountAmount,
    decimal FinalAmount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    string? PatientSignatureBase64 = null,
    DateTimeOffset? PatientSignedAt = null,
    string? DoctorSignatureBase64 = null,
    DateTimeOffset? DoctorSignedAt = null,
    string? ConsentNotes = null,
    string? AssistantName = null,
    string? DoctorName = null)
{
    public static TreatmentPlanDto FromDomain(TreatmentPlan plan) => new(
        plan.Id, plan.PatientId, plan.ClinicId, plan.DoctorId, plan.Name, plan.EstimatedCost,
        plan.StartDate, plan.EndDate, plan.Status, plan.Notes,
        plan.TotalOriginalCost, plan.DiscountPromoId, plan.PromotionCode, plan.DiscountAmount, plan.FinalAmount,
        plan.CreatedAt, plan.UpdatedAt,
        plan.PatientSignatureBase64, plan.PatientSignedAt,
        plan.DoctorSignatureBase64, plan.DoctorSignedAt,
        plan.ConsentNotes, plan.AssistantName);
}

public sealed record TreatmentPlanFinancialSummaryDto(
    Guid TreatmentPlanId,
    string PlanName,
    decimal EstimatedCost,
    decimal TotalOriginalCost,
    Guid? DiscountPromoId,
    string? PromotionCode,
    decimal DiscountAmount,
    decimal FinalAmount,
    IReadOnlyList<TreatmentStepDto> Steps);
