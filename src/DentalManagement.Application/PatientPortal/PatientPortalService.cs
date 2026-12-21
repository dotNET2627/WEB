using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Appointments.CreateAppointment;
using DentalManagement.Application.Common;
using DentalManagement.Application.Patients;
using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Doctors;
using DentalManagement.Domain.Patients;

namespace DentalManagement.Application.PatientPortal;

public sealed record PortalClinic(Guid Id, string Name, bool Joined);
public sealed record PortalProfile(string FullName, string? PatientCode, string ClinicName, string VerificationStatus)
{
    public IReadOnlyList<PortalClinic> Clinics { get; init; } = [];
    public Guid CurrentClinicId { get; init; }
}
public sealed record PortalDoctor(Guid Id, string Name, string? Specialty);
public sealed record PortalSlot(DateTimeOffset StartsAt, DateTimeOffset EndsAt);
public sealed record PortalVisit(Guid Id, string Status, DateTimeOffset StartsAt, DateTimeOffset? EndsAt,
    string? Reason, string? DoctorName, Guid? ClinicId = null, string? ClinicName = null);
public sealed record PortalMedicine(string Name, string Unit, int Quantity, string Dosage, string? Instructions);
public sealed record PortalPrescription(string Code, DateTimeOffset? IssuedAt, string Status, IReadOnlyList<PortalMedicine> Medicines);
public sealed record PortalMedicalHistory(string Type, string Name, string? Severity, string? Note, DateTimeOffset UpdatedAt);
public sealed record PortalTooth(int ToothNumber, string Condition, IReadOnlyList<string> Surfaces, string? Note);
public sealed record PortalInvoiceLine(string Description, int Quantity, decimal UnitPrice, decimal Amount, string? ToothNumber = null);
public sealed record PortalInvoice(Guid Id, string InvoiceNumber, string Status, decimal TotalAmount, decimal OutstandingAmount,
    decimal SubTotal, decimal DiscountAmount, string? Notes, DateTimeOffset IssuedAt, IReadOnlyList<PortalInvoiceLine> Lines);
public sealed record PortalTreatmentStep(Guid Id, string StepName, string Status, string? ToothNumber, string? DoctorName,
    string? Notes, int OrderIndex);
public sealed record PortalTreatmentPlan(Guid Id, string Name, string Status, string? DoctorName, DateTimeOffset StartDate,
    DateTimeOffset? EndDate, string? Notes, IReadOnlyList<PortalTreatmentStep> Steps);
public sealed record PortalTreatmentProgress(Guid Id, DateOnly Date, string? DoctorName, string CurrentTreatment,
    string NextTreatment, DateTimeOffset CreatedAt);
public sealed record PortalBookingRequest(Guid DoctorId, DateTimeOffset StartsAt, string? Reason, Guid? ClinicId = null);

public sealed class PatientPortalService(
    IPatientRepository patients, IClinicRepository clinics, IDoctorRepository doctors, IUserRepository users,
    IAppointmentRepository appointments, IPrescriptionRepository prescriptions, IInvoiceRepository invoiceRepository,
    ICommandHandler<CreateAppointmentCommand, Result<Guid>> createAppointment, IClock clock,
    ITreatmentPlanRepository? treatmentPlans = null, ITreatmentStepRepository? treatmentSteps = null,
    ITreatmentProgressRepository? treatmentProgress = null)
{
    private const int BookingDays = 60;

    public async Task<PortalProfile?> ProfileAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        var patient = await patients.GetByIdAsync(identity.PatientId, ct);
        var clinic = await clinics.GetByIdAsync(identity.ClinicId, ct);
        if (patient is null || clinic is not { IsActive: true }) return null;
        var memberships = patient.Clinics.Select(membership => membership.ClinicId).ToHashSet();
        memberships.Add(identity.ClinicId);
        var activeClinics = await clinics.GetAllAsync(activeOnly: true, ct);
        var accessible = activeClinics
            .Select(item => new PortalClinic(item.Id, item.Name, memberships.Contains(item.Id)))
            .ToArray();
        return new PortalProfile(patient.FullName, patient.PatientCode, clinic.Name, patient.VerificationStatus.ToString())
        {
            Clinics = accessible,
            CurrentClinicId = identity.ClinicId
        };
    }

    public Task<IReadOnlyList<PortalDoctor>> DoctorsAsync(PatientPortalIdentity identity, CancellationToken ct) =>
        DoctorsAsync(identity, null, ct);

    public async Task<IReadOnlyList<PortalDoctor>> DoctorsAsync(PatientPortalIdentity identity, Guid? clinicId, CancellationToken ct)
    {
        var targetClinicId = clinicId ?? identity.ClinicId;
        if (await clinics.GetByIdAsync(targetClinicId, ct) is not { IsActive: true } ||
            await patients.GetByIdAsync(targetClinicId, identity.PatientId, ct) is null)
            return [];
        var result = new List<PortalDoctor>();
        const int size = 100;
        for (var page = 1; ; page++)
        {
            var roster = await doctors.GetPagedAsync(page, size, targetClinicId, null, null, ct);
            var eligible = roster.Items.Where(doctor => doctor.WorkSchedules.Any(schedule => schedule.IsActive &&
                (schedule.ClinicId ?? doctor.ClinicId) == targetClinicId)).ToArray();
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
        PatientPortalIdentity identity, Guid doctorId, DateOnly date, CancellationToken ct, Guid? clinicId = null)
    {
        var now = clock.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        if (date < today || date > today.AddDays(BookingDays))
            return Result<IReadOnlyList<PortalSlot>>.Failure("portal.invalid_date", "Chọn ngày trong 60 ngày tới.");

        var targetClinicId = clinicId ?? identity.ClinicId;
        var clinic = await clinics.GetByIdAsync(targetClinicId, ct);
        if (clinic is not { IsActive: true })
            return Result<IReadOnlyList<PortalSlot>>.Failure("portal.clinic_unavailable", "Chi nhánh không tồn tại hoặc đã ngừng hoạt động.");
        if (await patients.GetByIdAsync(targetClinicId, identity.PatientId, ct) is null)
            return Result<IReadOnlyList<PortalSlot>>.Failure("portal.clinic_not_joined", "Bạn chưa có hồ sơ tại chi nhánh này. Hãy thêm hồ sơ trước khi đặt lịch.");

        var doctor = await doctors.GetByIdAsync(doctorId, ct);
        if (doctor is null || !doctor.IsAssignedTo(targetClinicId) ||
            await users.GetByIdAsync(doctor.UserId, ct) is not { IsActive: true })
            return Result<IReadOnlyList<PortalSlot>>.Failure("doctor.not_found", "Không tìm thấy bác sĩ có thể đặt lịch.");

        var slotDuration = TimeSpan.FromMinutes(clinic.AppointmentSlotMinutes);
        var floor = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset);
        var bookings = await appointments.GetByDateRangeAsync(floor.ToUniversalTime(), floor.AddDays(1).ToUniversalTime(), doctorId, targetClinicId, ct);
        var weekday = WorkScheduleItem.NormalizeDayOfWeek((int)date.DayOfWeek);
        var available = new SortedSet<DateTimeOffset>();
        foreach (var work in doctor.WorkSchedules)
        {
            if (!work.IsActive || work.DayOfWeek != weekday || (work.ClinicId ?? doctor.ClinicId) != targetClinicId ||
                !TimeOnly.TryParse(work.StartTime, out var startTime) || !TimeOnly.TryParse(work.EndTime, out var endTime))
                continue;
            var end = floor.Add(endTime.ToTimeSpan());
            for (var start = floor.Add(startTime.ToTimeSpan()); start + slotDuration <= end; start += slotDuration)
            {
                if (start <= now || bookings.Any(visit => visit.Status != AppointmentStatus.Cancelled &&
                    visit.StartsAt < start + slotDuration &&
                    (visit.EndsAt ?? visit.StartsAt + slotDuration) > start))
                    continue;
                available.Add(start);
            }
        }

        return Result<IReadOnlyList<PortalSlot>>.Success(available
            .Select(start => new PortalSlot(start, start + slotDuration)).ToArray());
    }

    public async Task<Result<Guid>> BookAsync(PatientPortalIdentity identity, PortalBookingRequest request, CancellationToken ct)
    {
        var now = clock.UtcNow;
        if (request.StartsAt <= now || request.StartsAt > now.AddDays(BookingDays + 1) || request.Reason?.Length > 500)
            return Result<Guid>.Failure("portal.invalid_booking", "Chọn khung giờ sắp tới và nhập lý do tối đa 500 ký tự.");

        var targetClinicId = request.ClinicId ?? identity.ClinicId;
        var date = DateOnly.FromDateTime(request.StartsAt.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        var slots = await AvailabilityAsync(identity, request.DoctorId, date, ct, targetClinicId);
        if (slots.IsFailure) return Result<Guid>.Failure(slots.Error!.Code, slots.Error.Message);
        var slot = slots.Value!.SingleOrDefault(item => item.StartsAt == request.StartsAt);
        if (slot is null)
            return Result<Guid>.Failure("appointment.conflict", "Khung giờ đã thay đổi. Hãy chọn giờ còn trống.");
        var reason = string.IsNullOrWhiteSpace(request.Reason) ? "Đặt lịch từ cổng bệnh nhân" : $"Đặt trực tuyến · {request.Reason.Trim()}";
        return await createAppointment.Handle(new(identity.PatientId, request.DoctorId, targetClinicId,
            slot.StartsAt, slot.EndsAt, reason, []), ct);
    }

    public async Task<Result> JoinClinicAsync(PatientPortalIdentity identity, Guid clinicId, CancellationToken ct)
    {
        if (clinicId == Guid.Empty || await clinics.GetByIdAsync(clinicId, ct) is not { IsActive: true })
            return Result.Failure("portal.clinic_unavailable", "Chi nhánh không tồn tại hoặc đã ngừng hoạt động.");
        var patient = await patients.GetByIdAsync(identity.PatientId, ct);
        if (patient is null)
            return Result.Failure("patient.not_found", "Không tìm thấy hồ sơ bệnh nhân.");
        if (patient.HasClinic(clinicId)) return Result.Success();
        var membership = new PatientClinicMembership(clinicId, null, null, clock.UtcNow);
        await patients.AddClinicAsync(identity.PatientId, membership, ct);
        return Result.Success();
    }

    public async Task<PagedResult<PortalVisit>> AppointmentsAsync(PatientPortalIdentity identity, PagedQuery query, CancellationToken ct)
    {
        var patient = await patients.GetByIdAsync(identity.PatientId, ct);
        var clinicIds = (patient?.Clinics.Select(membership => membership.ClinicId).Append(identity.ClinicId).Distinct().ToArray())
            ?? [identity.ClinicId];
        var page = await appointments.GetByPatientAsync(identity.PatientId, clinicIds, query, ct);
        var assigned = await doctors.GetByIdsAsync(page.Items.Select(appointment => appointment.DoctorId).Distinct().ToArray(), ct);
        var names = (await users.GetByIdsAsync(assigned.Select(doctor => doctor.UserId).Distinct().ToArray(), ct))
            .ToDictionary(user => user.Id, user => user.FullName);
        var doctorNames = assigned.ToDictionary(doctor => doctor.Id, doctor => names.GetValueOrDefault(doctor.UserId));
        var clinicNames = new Dictionary<Guid, string>();
        foreach (var clinicId in page.Items.Select(appointment => appointment.ClinicId).Distinct())
        {
            if (await clinics.GetByIdAsync(clinicId, ct) is { } clinic) clinicNames[clinicId] = clinic.Name;
        }
        return new(page.Items.Select(appointment => new PortalVisit(appointment.Id, appointment.Status.ToString(),
            appointment.StartsAt, appointment.EndsAt, appointment.Reason, doctorNames.GetValueOrDefault(appointment.DoctorId),
            appointment.ClinicId, clinicNames.GetValueOrDefault(appointment.ClinicId)))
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
        return new(page.Select(inv => new PortalInvoice(
                inv.Id, inv.InvoiceNumber, inv.Status.ToString(), inv.TotalAmount, inv.OutstandingAmount,
                inv.SubTotal, inv.DiscountValue, inv.Notes, inv.IssuedAt,
                inv.Lines.Select(line => new PortalInvoiceLine(line.Description, line.Quantity, line.UnitPrice, line.Amount, line.ToothNumber)).ToArray()))
            .ToArray(), query.Page, query.PageSize, all.Count);
    }

    public async Task<IReadOnlyList<PortalTreatmentPlan>> TreatmentPlansAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        if (treatmentPlans is null) return [];
        var plans = await treatmentPlans.GetByPatientIdAsync(identity.ClinicId, identity.PatientId, ct);
        if (plans.Count == 0) return [];

        var stepsByPlan = new Dictionary<Guid, IReadOnlyList<Domain.Treatments.TreatmentStep>>();
        var doctorIds = new HashSet<Guid>();
        foreach (var plan in plans)
        {
            if (plan.DoctorId is { } dId) doctorIds.Add(dId);
            var steps = treatmentSteps is not null
                ? await treatmentSteps.GetByTreatmentPlanIdAsync(identity.ClinicId, plan.Id, ct)
                : [];
            stepsByPlan[plan.Id] = steps;
            foreach (var step in steps)
            {
                if (step.DoctorId is { } stepDocId) doctorIds.Add(stepDocId);
            }
        }

        var doctorNames = new Dictionary<Guid, string>();
        if (doctorIds.Count > 0)
        {
            var docs = await doctors.GetByIdsAsync(doctorIds.ToArray(), ct);
            var userNames = (await users.GetByIdsAsync(docs.Select(d => d.UserId).Distinct().ToArray(), ct))
                .ToDictionary(u => u.Id, u => u.FullName);
            foreach (var doc in docs)
            {
                if (userNames.TryGetValue(doc.UserId, out var name))
                    doctorNames[doc.Id] = name;
            }
        }

        return plans
            .OrderByDescending(p => p.CreatedAt)
            .Select(plan => new PortalTreatmentPlan(
                plan.Id,
                plan.Name,
                plan.Status.ToString(),
                plan.DoctorId is { } dId ? doctorNames.GetValueOrDefault(dId) : null,
                plan.StartDate,
                plan.EndDate,
                plan.Notes,
                stepsByPlan[plan.Id]
                    .OrderBy(s => s.OrderIndex)
                    .Select(s => new PortalTreatmentStep(
                        s.Id,
                        s.StepName,
                        s.Status.ToString(),
                        s.ToothNumber,
                        s.DoctorId is { } sdId ? doctorNames.GetValueOrDefault(sdId) : null,
                        s.Notes,
                        s.OrderIndex))
                    .ToArray()))
            .ToArray();
    }

    public async Task<IReadOnlyList<PortalTreatmentProgress>> TreatmentProgressAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        if (treatmentProgress is null) return [];
        var entries = await treatmentProgress.ListAsync(identity.ClinicId, identity.PatientId, ct);
        return entries
            .OrderByDescending(e => e.Date)
            .ThenByDescending(e => e.CreatedAt)
            .Select(e => new PortalTreatmentProgress(
                e.Id,
                e.Date,
                e.DoctorName,
                e.CurrentTreatment,
                e.NextTreatment,
                e.CreatedAt))
            .ToArray();
    }
}
