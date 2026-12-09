using DentalManagement.Application.Common;
using FluentValidation;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.ExportTreatmentPlanPdf;

public sealed record ExportTreatmentPlanPdfResult(byte[] Content, string FileName);

public sealed record ExportTreatmentPlanPdfQuery(
    Guid ClinicId,
    Guid PatientId,
    Guid PlanId) : IQuery;

public interface IQuery;

public sealed class ExportTreatmentPlanPdfQueryValidator : AbstractValidator<ExportTreatmentPlanPdfQuery>
{
    public ExportTreatmentPlanPdfQueryValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty();
        RuleFor(x => x.PatientId).NotEmpty();
        RuleFor(x => x.PlanId).NotEmpty();
    }
}