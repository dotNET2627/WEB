using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Persistence.Documents;

namespace DentalManagement.Infrastructure.Persistence.Mappings;

internal static class TreatmentPlanDocumentMapper
{
    public static TreatmentPlanDocument ToDocument(TreatmentPlan plan) => new()
    {
        Id = plan.Id,
        PatientId = plan.PatientId,
        ClinicId = plan.ClinicId,
        DoctorId = plan.DoctorId,
        AssistantName = plan.AssistantName,
        Name = plan.Name,
        EstimatedCost = plan.EstimatedCost,
        StartDate = plan.StartDate,
        EndDate = plan.EndDate,
        Status = plan.Status.ToString(),
        Notes = plan.Notes,
        TotalOriginalCost = plan.TotalOriginalCost,
        DiscountPromoId = plan.DiscountPromoId,
        PromotionCode = plan.PromotionCode,
        DiscountAmount = plan.DiscountAmount,
        FinalAmount = plan.FinalAmount,
        PatientSignatureBase64 = plan.PatientSignatureBase64,
        PatientSignedAt = plan.PatientSignedAt,
        DoctorSignatureBase64 = plan.DoctorSignatureBase64,
        DoctorSignedAt = plan.DoctorSignedAt,
        ConsentNotes = plan.ConsentNotes,
        CreatedAt = plan.CreatedAt,
        UpdatedAt = plan.UpdatedAt
    };

    public static TreatmentPlan ToDomain(TreatmentPlanDocument doc)
    {
        var status = Enum.TryParse<TreatmentPlanStatus>(doc.Status, out var parsedStatus)
            ? parsedStatus
            : TreatmentPlanStatus.InProgress;

        return TreatmentPlan.Rehydrate(
            doc.Id,
            doc.PatientId,
            doc.ClinicId,
            doc.Name,
            doc.EstimatedCost,
            doc.StartDate,
            doc.EndDate,
            doc.DoctorId,
            status,
            doc.Notes,
            doc.TotalOriginalCost,
            doc.DiscountPromoId,
            doc.PromotionCode,
            doc.DiscountAmount,
            doc.FinalAmount,
            doc.CreatedAt,
            doc.UpdatedAt,
            doc.PatientSignatureBase64,
            doc.PatientSignedAt,
            doc.DoctorSignatureBase64,
            doc.DoctorSignedAt,
            doc.ConsentNotes,
            doc.AssistantName);
    }
}
