using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Appointments.GetTodayAppointments;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Appointments.ListAppointments;

public sealed record ListPatientAppointmentsQuery(Guid ClinicId, Guid PatientId, PagedQuery Page);

public sealed record PatientAppointmentDto(
    Guid Id,
    DateTimeOffset StartsAt,
    DateTimeOffset? EndsAt,
    string Status,
    string? DoctorName,
    string? Reason,
    IReadOnlyList<PlannedServiceItemDto> PlannedServices);

public sealed class ListPatientAppointmentsHandler(
    IAppointmentRepository appointments,
    IPatientRepository patients,
    IDoctorRepository doctors,
    IUserRepository users)
    : IQueryHandler<ListPatientAppointmentsQuery, Result<PagedResult<PatientAppointmentDto>>>
{
    public async Task<Result<PagedResult<PatientAppointmentDto>>> Handle(
        ListPatientAppointmentsQuery query, CancellationToken cancellationToken)
    {
        if (await patients.GetByIdAsync(query.ClinicId, query.PatientId, cancellationToken) is null)
            return Result<PagedResult<PatientAppointmentDto>>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

        var result = await appointments.GetByPatientAsync(query.ClinicId, query.PatientId, query.Page, cancellationToken);
        var doctorProfiles = await doctors.GetByIdsAsync(result.Items.Select(x => x.DoctorId).Distinct(), cancellationToken);
        var userProfiles = await users.GetByIdsAsync(doctorProfiles.Select(x => x.UserId).Distinct(), cancellationToken);
        var namesByUser = userProfiles.ToDictionary(x => x.Id, x => x.FullName);
        var namesByDoctor = doctorProfiles.ToDictionary(x => x.Id, x => namesByUser.GetValueOrDefault(x.UserId));

        var items = result.Items.Select(x => new PatientAppointmentDto(
            x.Id,
            x.StartsAt,
            x.EndsAt,
            x.Status.ToString(),
            namesByDoctor.GetValueOrDefault(x.DoctorId),
            x.Reason,
            x.PlannedServices.Select(service => new PlannedServiceItemDto(
                service.ServiceId, service.ServiceName, service.UnitPrice, service.ToothNumber)).ToArray())).ToArray();

        return Result<PagedResult<PatientAppointmentDto>>.Success(
            new PagedResult<PatientAppointmentDto>(items, result.Page, result.PageSize, result.TotalCount));
    }
}
