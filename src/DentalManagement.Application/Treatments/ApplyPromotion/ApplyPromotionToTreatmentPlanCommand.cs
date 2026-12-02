namespace DentalManagement.Application.Treatments.ApplyPromotion;

public sealed record ApplyPromotionToTreatmentPlanCommand(
    Guid TreatmentPlanId,
    string PromoCode);
