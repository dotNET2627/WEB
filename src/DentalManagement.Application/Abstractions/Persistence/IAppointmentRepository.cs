using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Doctors;
using DentalManagement.Application.Common;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IAppointmentRepository
{
    Task<Appointment?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<Appointment>> GetByDateRangeAsync(
        DateTimeOffset from,
        DateTimeOffset to,
        Guid? doctorId,
        CancellationToken cancellationToken) =>
        GetByDateRangeAsync(from, to, doctorId, null, cancellationToken);

    Task<IReadOnlyList<Appointment>> GetByDateRangeAsync(
        DateTimeOffset from,
        DateTimeOffset to,
        Guid? doctorId,
        Guid? clinicId,
        CancellationToken cancellationToken);
    Task<IReadOnlyList<Appointment>> GetByClinicAndDateAsync(
        Guid clinicId,
        DateOnly date,
        CancellationToken cancellationToken,
        Guid? doctorId = null);
    Task<PagedResult<Appointment>> GetByPatientAsync(
        Guid clinicId, Guid patientId, PagedQuery page, CancellationToken cancellationToken);
    Task<PagedResult<Appointment>> GetByPatientAsync(
        Guid patientId, IReadOnlyCollection<Guid> clinicIds, PagedQuery page, CancellationToken cancellationToken);
    Task<Doctor?> LockDoctorScheduleAsync(Guid doctorId, Guid clinicId, CancellationToken cancellationToken);
    Task<bool> HasDoctorConflictAsync(
        Guid doctorId,
        DateTimeOffset startsAt,
        DateTimeOffset? endsAt,
        Guid? excludingAppointmentId,
        CancellationToken cancellationToken);
    Task AddAsync(Appointment appointment, CancellationToken cancellationToken);
    Task ReplaceAsync(Appointment appointment, CancellationToken cancellationToken);
}
