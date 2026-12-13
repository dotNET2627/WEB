using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Appointments.CreateAppointment;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Doctors;

namespace DentalManagement.Application.PatientPortal;

public sealed record PortalProfile(string FullName, string? PatientCode, string ClinicName, string VerificationStatus);
public sealed record PortalDoctor(Guid Id, string Name, string? Specialty);
public sealed record PortalSlot(DateTimeOffset StartsAt, DateTimeOffset EndsAt);
public sealed record PortalVisit(Guid Id, string Status, DateTimeOffset StartsAt, DateTimeOffset? EndsAt,
    string? Reason, string? DoctorName);
public sealed record PortalMedicine(string Name, string Unit, int Quantity, string Dosage, string? Instructions);
public sealed record PortalPrescription(string Code, DateTimeOffset? IssuedAt, string Status, IReadOnlyList<PortalMedicine> Medicines);
public sealed record PortalMedicalHistory(string Type, string Name, string? Severity, string? Note, DateTimeOffset UpdatedAt);
public sealed record PortalTooth(int ToothNumber, string Condition, IReadOnlyList<string> Surfaces, string? Note);
public sealed record PortalInvoice(string InvoiceNumber, string Status, decimal TotalAmount, decimal OutstandingAmount, DateTimeOffset IssuedAt);
public sealed record PortalBookingRequest(Guid DoctorId, DateTimeOffset StartsAt, string? Reason);

public sealed class PatientPortalService(
    IPatientRepository patients, IClinicRepository clinics, IDoctorRepository doctors, IUserRepository users,
    IAppointmentRepository appointments, IPrescriptionRepository prescriptions, IInvoiceRepository invoiceRepository,
    ICommandHandler<CreateAppointmentCommand, Result<Guid>> createAppointment, IClock clock)
{
    private const int BookingDays = 60;

    public async Task<PortalProfile?> ProfileAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        var patient = await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct);
        var clinic = await clinics.GetByIdAsync(identity.ClinicId, ct);
        return patient is not null && clinic is { IsActive: true }
            ? new(patient.FullName, patient.PatientCode, clinic.Name, patient.VerificationStatus.ToString()) : null;
    }

    public async Task<IReadOnlyList<PortalDoctor>> DoctorsAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        var result = new List<PortalDoctor>();
        const int size = 100;
        for (var page = 1; ; page++)
        {
            var roster = await doctors.GetPagedAsync(page, size, identity.ClinicId, null, null, ct);
            var eligible = roster.Items.Where(doctor => doctor.WorkSchedules.Any(schedule => schedule.IsActive &&
                (schedule.ClinicId ?? doctor.ClinicId) == identity.ClinicId)).ToArray();
            if (eligible.Length != 0)
            {
                var profiles = (await users.GetByIdsAsync(eligible.Select(doctor => doctor.UserId).ToArray(), ct))
                    .Where(user => user.IsActive).ToDictionary(user => user.Id, user => user.FullName);
                result.AddRange(eligible.Where(doctor => profiles.ContainsKey(doctor.UserId))
                    .Select(doctor => new PortalDoctor(doctor.Id, profiles[doctor.UserId], doctor.Specialty)));
            }
            if ((long)page * size >= roster.TotalCount || roster.Items.Count == 0) break;
        }
        return result.OrderBy(doctor => doctor.Name).ToArray();
    }

    public async Task<Result<IReadOnlyList<PortalSlot>>> AvailabilityAsync(
        PatientPortalIdentity identity, Guid doctorId, DateOnly date, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        if (date < today || date > today.AddDays(BookingDays))
            return Result<IReadOnlyList<PortalSlot>>.Failure("portal.invalid_date", "Chọn ngày trong 60 ngày tới.");

        var doctor = await doctors.GetByIdAsync(doctorId, ct);
        if (doctor is null || !doctor.IsAssignedTo(identity.ClinicId) ||
            await users.GetByIdAsync(doctor.UserId, ct) is not { IsActive: true })
            return Result<IReadOnlyList<PortalSlot>>.Failure("doctor.not_found", "Không tìm thấy bác sĩ có thể đặt lịch.");

        var floor = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset);
        var bookings = await appointments.GetByDateRangeAsync(floor.ToUniversalTime(), floor.AddDays(1).ToUniversalTime(), doctorId, ct);
        var weekday = WorkScheduleItem.NormalizeDayOfWeek((int)date.DayOfWeek);
        var available = new SortedSet<DateTimeOffset>();
        foreach (var work in doctor.WorkSchedules)
        {
            if (!work.IsActive || work.DayOfWeek != weekday || (work.ClinicId ?? doctor.ClinicId) != identity.ClinicId ||
                !TimeOnly.TryParse(work.StartTime, out var startTime) || !TimeOnly.TryParse(work.EndTime, out var endTime))
                continue;
            var end = floor.Add(endTime.ToTimeSpan());
            for (var start = floor.Add(startTime.ToTimeSpan()); start + Appointment.DefaultDuration <= end; start += Appointment.DefaultDuration)
            {
                if (start <= now || bookings.Any(visit => visit.Status != AppointmentStatus.Cancelled &&
                    visit.StartsAt < start + Appointment.DefaultDuration &&
                    (visit.EndsAt ?? visit.StartsAt + Appointment.DefaultDuration) > start))
                    continue;
                available.Add(start);
            }
        }

        return Result<IReadOnlyList<PortalSlot>>.Success(available
            .Select(start => new PortalSlot(start, start + Appointment.DefaultDuration)).ToArray());
    }

    public async Task<Result<Guid>> BookAsync(PatientPortalIdentity identity, PortalBookingRequest request, CancellationToken ct)
    {
        var now = clock.UtcNow;
        if (request.StartsAt <= now || request.StartsAt > now.AddDays(BookingDays + 1) || request.Reason?.Length > 500)
            return Result<Guid>.Failure("portal.invalid_booking", "Chọn khung giờ sắp tới và nhập lý do tối đa 500 ký tự.");

        var date = DateOnly.FromDateTime(request.StartsAt.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        var slots = await AvailabilityAsync(identity, request.DoctorId, date, ct);
        if (slots.IsFailure) return Result<Guid>.Failure(slots.Error!.Code, slots.Error.Message);
        var slot = slots.Value!.SingleOrDefault(item => item.StartsAt == request.StartsAt);
        if (slot is null)
            return Result<Guid>.Failure("appointment.conflict", "Khung giờ đã thay đổi. Hãy chọn giờ còn trống.");
        var reason = string.IsNullOrWhiteSpace(request.Reason) ? "Đặt lịch từ cổng bệnh nhân" : $"Đặt trực tuyến · {request.Reason.Trim()}";
        return await createAppointment.Handle(new(identity.PatientId, request.DoctorId, identity.ClinicId,
            slot.StartsAt, slot.EndsAt, reason, []), ct);
    }

    public async Task<PagedResult<PortalVisit>> AppointmentsAsync(PatientPortalIdentity identity, PagedQuery query, CancellationToken ct)
    {
        var page = await appointments.GetByPatientAsync(identity.ClinicId, identity.PatientId, query, ct);
        var assigned = await doctors.GetByIdsAsync(page.Items.Select(appointment => appointment.DoctorId).Distinct().ToArray(), ct);
        var names = (await users.GetByIdsAsync(assigned.Select(doctor => doctor.UserId).Distinct().ToArray(), ct))
            .ToDictionary(user => user.Id, user => user.FullName);
        var doctorNames = assigned.ToDictionary(doctor => doctor.Id, doctor => names.GetValueOrDefault(doctor.UserId));
        return new(page.Items.Select(appointment => new PortalVisit(appointment.Id, appointment.Status.ToString(),
            appointment.StartsAt, appointment.EndsAt, appointment.Reason, doctorNames.GetValueOrDefault(appointment.DoctorId)))
            .ToArray(), page.Page, page.PageSize, page.TotalCount);
    }

    public async Task<PagedResult<PortalPrescription>> PrescriptionsAsync(PatientPortalIdentity identity, PagedQuery query, CancellationToken ct)
    {
        var page = await prescriptions.ListAsync(identity.ClinicId, identity.PatientId, null, query, ct, issuedOnly: true);
        return new(page.Items.Select(order => new PortalPrescription(order.Code, order.IssuedAt, order.Status.ToString(),
            order.Lines.Select(line => new PortalMedicine(line.Name, line.Unit, line.Quantity, line.Dosage, line.Instructions)).ToArray()))
            .ToArray(), page.Page, page.PageSize, page.TotalCount);
    }

    public async Task<IReadOnlyList<PortalMedicalHistory>> MedicalHistoryAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        var patient = await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct);
        return patient is null
            ? []
            : patient.MedicalHistory
                .Select(item => new PortalMedicalHistory(item.Type, item.Name, item.Severity, item.Note, item.UpdatedAt))
                .ToArray();
    }

    public async Task<IReadOnlyList<PortalTooth>> OdontogramAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        var patient = await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct);
        return patient is null
            ? []
            : patient.Teeth
                .Select(tooth => new PortalTooth(tooth.ToothNumber, tooth.Condition.ToString(), tooth.Surfaces.Select(s => s.ToString()).ToArray(), tooth.Note))
                .ToArray();
    }

    public async Task<PagedResult<PortalInvoice>> InvoicesAsync(PatientPortalIdentity identity, PagedQuery query, CancellationToken ct)
    {
        var all = await invoiceRepository.GetByClinicAsync(identity.ClinicId, null, null, identity.PatientId, ct);
        var page = all.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize).ToArray();
        return new(page.Select(inv => new PortalInvoice(inv.InvoiceNumber, inv.Status.ToString(), inv.TotalAmount, inv.OutstandingAmount, inv.IssuedAt)).ToArray(),
            query.Page, query.PageSize, all.Count);
    }
}
