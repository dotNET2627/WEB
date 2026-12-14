using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Patients;
using DentalManagement.Application.Treatments.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.GetTreatmentPlansByPatient;

public sealed class GetTreatmentPlansByPatientHandler(ITreatmentPlanRepository treatmentPlans, IPatientDoctorDirectory doctors)
    : IQueryHandler<GetTreatmentPlansByPatientQuery, Result<IReadOnlyList<TreatmentPlanDto>>>
{
    public async Task<Result<IReadOnlyList<TreatmentPlanDto>>> Handle(
        GetTreatmentPlansByPatientQuery query,
        CancellationToken cancellationToken)
    {
        var plans = await treatmentPlans.GetByPatientIdAsync(query.ClinicId, query.PatientId, cancellationToken);
        var names = await doctors.GetNamesAsync(query.ClinicId, plans.Select(p => p.DoctorId).OfType<Guid>(), cancellationToken);
        var dtos = plans.Select(plan => TreatmentPlanDto.FromDomain(plan) with
        {
            DoctorName = plan.DoctorId is { } id ? names.GetValueOrDefault(id) : null
        }).ToList();

        return Result<IReadOnlyList<TreatmentPlanDto>>.Success(dtos);
    }
}
