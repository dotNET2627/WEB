using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Recalls.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Recalls;

namespace DentalManagement.Application.Recalls.GetFollowUpRecalls;

public sealed class GetFollowUpRecallsHandler(
    IFollowUpRecallRepository recallRepository,
    IPatientRepository patientRepository) : IQueryHandler<GetFollowUpRecallsQuery, Result<IReadOnlyList<FollowUpRecallDto>>>
{
    public async Task<Result<IReadOnlyList<FollowUpRecallDto>>> Handle(GetFollowUpRecallsQuery query, CancellationToken cancellationToken)
    {
        var effectiveToDate = query.OverdueOnly ? DateTimeOffset.UtcNow : query.ToDate;
        var effectiveStatus = query.OverdueOnly ? FollowUpRecallStatus.Pending : query.Status;

        var recalls = await recallRepository.GetByClinicAsync(
            query.ClinicId,
            effectiveStatus,
            query.FromDate,
            effectiveToDate,
            cancellationToken);

        var patientIds = recalls.Select(r => r.PatientId).Distinct().ToList();
        var patients = patientIds.Count > 0
            ? await patientRepository.GetByIdsAsync(query.ClinicId, patientIds, cancellationToken)
            : [];

        var patientMap = patients.ToDictionary(p => p.Id);

        var result = recalls.Select(r =>
        {
            patientMap.TryGetValue(r.PatientId, out var patient);
            return new FollowUpRecallDto(
                r.Id,
                r.ClinicId,
                r.PatientId,
                patient?.PatientCode ?? "---",
                patient?.FullName ?? "Khách hàng",
                patient?.PhoneNumber,
                r.DoctorId,
                r.TreatmentPlanId,
                r.TreatmentStepId,
                r.ProcedureName,
                r.CompletedAt,
                r.DueDate,
                r.IntervalDays,
                r.Status,
                r.CallNotes,
                r.LastCalledAt,
                r.BookedAppointmentId,
                r.CreatedAt,
                r.UpdatedAt);
        }).ToList();

        return Result<IReadOnlyList<FollowUpRecallDto>>.Success(result);
    }
}
