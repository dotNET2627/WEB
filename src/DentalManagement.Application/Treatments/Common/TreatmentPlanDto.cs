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
    DateTimeOffset UpdatedAt);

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
