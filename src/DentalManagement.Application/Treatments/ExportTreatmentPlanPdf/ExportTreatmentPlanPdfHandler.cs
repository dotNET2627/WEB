using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.ExportTreatmentPlanPdf;

public sealed class ExportTreatmentPlanPdfHandler(
    ITreatmentPlanRepository treatmentPlanRepository,
    ITreatmentStepRepository treatmentStepRepository,
    IPatientRepository patientRepository,
    IClinicRepository clinicRepository,
    IDoctorRepository doctorRepository,
    IUserRepository userRepository,
    ITreatmentPlanPdfGenerator pdfGenerator) : IQueryHandler<ExportTreatmentPlanPdfQuery, Result<ExportTreatmentPlanPdfResult>>
{
    public async Task<Result<ExportTreatmentPlanPdfResult>> Handle(ExportTreatmentPlanPdfQuery query, CancellationToken cancellationToken)
    {
        var plan = await treatmentPlanRepository.GetByIdAsync(query.PlanId, cancellationToken);
        if (plan is null || plan.ClinicId != query.ClinicId || plan.PatientId != query.PatientId)
        {
            return Result<ExportTreatmentPlanPdfResult>.Failure("treatment_plan.not_found", "Không tìm thấy phác đồ điều trị.");
        }

        var patient = await patientRepository.GetByIdAsync(query.ClinicId, query.PatientId, cancellationToken);
        if (patient is null)
        {
            return Result<ExportTreatmentPlanPdfResult>.Failure("patient.not_found", "Không tìm thấy thông tin bệnh nhân.");
        }

        var clinic = await clinicRepository.GetByIdAsync(query.ClinicId, cancellationToken);
        var steps = await treatmentStepRepository.GetByTreatmentPlanIdAsync(query.ClinicId, query.PlanId, cancellationToken);

        string? doctorName = null;
        if (plan.DoctorId.HasValue)
        {
            var doctor = await doctorRepository.GetByIdAsync(plan.DoctorId.Value, cancellationToken);
            if (doctor is not null)
            {
                var user = await userRepository.GetByIdAsync(doctor.UserId, cancellationToken);
                doctorName = user?.FullName;
            }
        }

        var model = new TreatmentPlanPdfModel(
            clinic,
            patient,
            doctorName,
            plan,
            steps.OrderBy(s => s.OrderIndex).ToList());

        var pdfBytes = pdfGenerator.Generate(model);
        var safeCode = string.IsNullOrWhiteSpace(patient.PatientCode) ? patient.Id.ToString("N")[..8] : patient.PatientCode;
        var fileName = $"KeHoachDieuTri_{safeCode}_{plan.Id.ToString("N")[..6]}.pdf";

        return Result<ExportTreatmentPlanPdfResult>.Success(new ExportTreatmentPlanPdfResult(pdfBytes, fileName));
    }
}