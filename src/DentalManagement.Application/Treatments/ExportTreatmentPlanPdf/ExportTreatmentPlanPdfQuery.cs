using DentalManagement.Application.Common;

namespace DentalManagement.Application.Treatments.ExportTreatmentPlanPdf;

public sealed record ExportTreatmentPlanPdfResult(byte[] Content, string FileName);

public sealed record ExportTreatmentPlanPdfQuery(
    Guid ClinicId,
    Guid PatientId,
    Guid PlanId) : IQuery<Result<ExportTreatmentPlanPdfResult>>;
