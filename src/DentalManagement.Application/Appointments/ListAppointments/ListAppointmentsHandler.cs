using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Appointments.ListAppointments;

public sealed class ListAppointmentsHandler
    : IQueryHandler<ListAppointmentsQuery, Result<IReadOnlyList<AppointmentSummaryDto>>>
{
    private readonly IAppointmentRepository _appointments;
    private readonly IPatientRepository _patients;
    private readonly IDoctorRepository _doctors;
    private readonly IUserRepository _users;

    public ListAppointmentsHandler(
        IAppointmentRepository appointments,
        IPatientRepository patients,
        IDoctorRepository doctors,
        IUserRepository users)
    {
        _appointments = appointments;
        _patients = patients;
        _doctors = doctors;
        _users = users;
    }

    public async Task<Result<IReadOnlyList<AppointmentSummaryDto>>> Handle(
        ListAppointmentsQuery query,
        CancellationToken cancellationToken)
    {
        var appointments = await _appointments.GetByDateRangeAsync(
            query.From,
            query.To,
            query.DoctorId,
            query.ClinicId,
            cancellationToken);

        if (appointments.Count == 0)
            return Result<IReadOnlyList<AppointmentSummaryDto>>.Success([]);

        var patientIds = appointments.Select(a => a.PatientId).Distinct().ToArray();
        var patientsById = (await _patients.GetByIdsAsync(query.ClinicId, patientIds, cancellationToken))
            .ToDictionary(patient => patient.Id);

        var doctorsById = (await _doctors.GetByIdsAsync(
                appointments.Select(a => a.DoctorId).Distinct().ToArray(), cancellationToken))
            .ToDictionary(doctor => doctor.Id);
        var usersById = (await _users.GetByIdsAsync(
                doctorsById.Values.Select(doctor => doctor.UserId).Distinct().ToArray(), cancellationToken))
            .ToDictionary(user => user.Id);

        var dtos = appointments
            .Select(a => new AppointmentSummaryDto(
                a.Id,
                a.PatientId,
                patientsById.GetValueOrDefault(a.PatientId)?.FullName,
                a.DoctorId,
                doctorsById.TryGetValue(a.DoctorId, out var doctor)
                    ? usersById.GetValueOrDefault(doctor.UserId)?.FullName
                    : null,
                a.ClinicId,
                a.StartsAt,
                a.EndsAt,
                a.Status.ToString(),
                a.Reason))
            .ToList();

        return Result<IReadOnlyList<AppointmentSummaryDto>>.Success(dtos);
    }
}
