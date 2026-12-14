namespace DentalManagement.Api.Contracts;

public sealed record CreateTreatmentPlanRequest(
    string Name,
    decimal EstimatedCost,
    DateTimeOffset StartDate,
    DateTimeOffset? EndDate,
    Guid? DoctorId,
    string? Notes,
    string? AssistantName = null);

public sealed record ApplyPromotionToTreatmentPlanRequest(
    string PromoCode);

public sealed record SignTreatmentPlanRequest(
    string? PatientSignatureBase64,
    string? DoctorSignatureBase64,
    string? ConsentNotes);
