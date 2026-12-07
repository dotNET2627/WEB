using DentalManagement.Domain.Recalls;
using DentalManagement.Infrastructure.Persistence.Documents;

namespace DentalManagement.Infrastructure.Persistence.Mappings;

internal static class FollowUpRecallDocumentMapper
{
    public static FollowUpRecallDocument ToDocument(FollowUpRecall recall) => new()
    {
        Id = recall.Id,
        ClinicId = recall.ClinicId,
        PatientId = recall.PatientId,
        DoctorId = recall.DoctorId,
        TreatmentPlanId = recall.TreatmentPlanId,
        TreatmentStepId = recall.TreatmentStepId,
        ProcedureName = recall.ProcedureName,
        CompletedAt = recall.CompletedAt,
        DueDate = recall.DueDate,
        IntervalDays = recall.IntervalDays,
        Status = recall.Status.ToString(),
        CallNotes = recall.CallNotes,
        LastCalledAt = recall.LastCalledAt,
        BookedAppointmentId = recall.BookedAppointmentId,
        CreatedAt = recall.CreatedAt,
        UpdatedAt = recall.UpdatedAt
    };

    public static FollowUpRecall ToDomain(FollowUpRecallDocument doc)
    {
        var status = Enum.TryParse<FollowUpRecallStatus>(doc.Status, out var parsedStatus)
            ? parsedStatus
            : FollowUpRecallStatus.Pending;

        return FollowUpRecall.Rehydrate(
            doc.Id,
            doc.ClinicId,
            doc.PatientId,
            doc.DoctorId,
            doc.TreatmentPlanId,
            doc.TreatmentStepId,
            doc.ProcedureName,
            doc.CompletedAt,
            doc.DueDate,
            doc.IntervalDays,
            status,
            doc.CallNotes,
            doc.LastCalledAt,
            doc.BookedAppointmentId,
            doc.CreatedAt,
            doc.UpdatedAt);
    }
}
