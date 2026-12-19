using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Doctors;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoAppointmentRepository : IAppointmentRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoAppointmentRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<Appointment?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var filter = Builders<AppointmentDocument>.Filter.Eq(document => document.Id, id);
        var document = _sessionAccessor.Current is { } session
            ? await _context.Appointments.Find(session, filter).FirstOrDefaultAsync(cancellationToken)
            : await _context.Appointments.Find(filter).FirstOrDefaultAsync(cancellationToken);

        return document is null ? null : AppointmentDocumentMapper.ToDomain(document);
    }

    public Task<IReadOnlyList<Appointment>> GetByDateRangeAsync(
        DateTimeOffset from,
        DateTimeOffset to,
        Guid? doctorId,
        CancellationToken cancellationToken) =>
        GetByDateRangeAsync(from, to, doctorId, null, cancellationToken);

    public async Task<IReadOnlyList<Appointment>> GetByDateRangeAsync(
        DateTimeOffset from,
        DateTimeOffset to,
        Guid? doctorId,
        Guid? clinicId,
        CancellationToken cancellationToken)
    {
        var builder = Builders<AppointmentDocument>.Filter;
        var earliestDefaultStart = from <= DateTimeOffset.MinValue.Add(Appointment.DefaultDuration)
            ? DateTimeOffset.MinValue
            : from.Subtract(Appointment.DefaultDuration);

        var filter = builder.And(
            builder.Lt(d => d.StartsAt, to),
            builder.Or(
                builder.And(builder.Eq(d => d.EndsAt, null), builder.Gt(d => d.StartsAt, earliestDefaultStart)),
                builder.Gt(d => d.EndsAt, from)));

        if (doctorId is not null)
            filter &= builder.Eq(d => d.DoctorId, doctorId.Value);

        if (clinicId is not null)
            filter &= builder.Eq(d => d.ClinicId, clinicId.Value);

        var documents = _sessionAccessor.Current is { } session
            ? await _context.Appointments.Find(session, filter).ToListAsync(cancellationToken)
            : await _context.Appointments.Find(filter).ToListAsync(cancellationToken);

        return documents.Select(AppointmentDocumentMapper.ToDomain).ToList();
    }

    public async Task<IReadOnlyList<Appointment>> GetByClinicAndDateAsync(
        Guid clinicId,
        DateOnly date,
        CancellationToken cancellationToken,
        Guid? doctorId = null)
    {
        var from = new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime();
        var to = from.AddDays(1);

        var builder = Builders<AppointmentDocument>.Filter;
        var filter = builder.And(
            builder.Eq(d => d.ClinicId, clinicId),
            builder.Gte(d => d.StartsAt, from),
            builder.Lt(d => d.StartsAt, to));
        if (doctorId is { } assignedDoctor)
            filter &= builder.Eq(d => d.DoctorId, assignedDoctor);

        var documents = _sessionAccessor.Current is { } session
            ? await _context.Appointments.Find(session, filter).SortBy(d => d.StartsAt).ToListAsync(cancellationToken)
            : await _context.Appointments.Find(filter).SortBy(d => d.StartsAt).ToListAsync(cancellationToken);

        return documents.Select(AppointmentDocumentMapper.ToDomain).ToList();
    }

    public async Task<PagedResult<Appointment>> GetByPatientAsync(
        Guid clinicId, Guid patientId, PagedQuery page, CancellationToken cancellationToken)
    {
        var filter = Builders<AppointmentDocument>.Filter.Where(x => x.ClinicId == clinicId && x.PatientId == patientId);
        return await GetPagedAsync(filter, page, cancellationToken);
    }

    public async Task<PagedResult<Appointment>> GetByPatientAsync(
        Guid patientId, IReadOnlyCollection<Guid> clinicIds, PagedQuery page, CancellationToken cancellationToken)
    {
        var ids = clinicIds.Distinct().ToArray();
        if (ids.Length == 0)
            return new PagedResult<Appointment>([], page.NormalizedPage, page.NormalizedPageSize, 0);
        var builder = Builders<AppointmentDocument>.Filter;
        var filter = builder.And(
            builder.Eq(x => x.PatientId, patientId),
            builder.In(x => x.ClinicId, ids));
        return await GetPagedAsync(filter, page, cancellationToken);
    }

    private async Task<PagedResult<Appointment>> GetPagedAsync(
        FilterDefinition<AppointmentDocument> filter, PagedQuery page, CancellationToken cancellationToken)
    {
        var size = page.NormalizedPageSize;
        var number = page.NormalizedPage;
        var documents = await _context.Appointments.Find(filter)
            .SortByDescending(x => x.StartsAt).ThenByDescending(x => x.Id)
            .Skip((number - 1) * size).Limit(size).ToListAsync(cancellationToken);
        var count = await _context.Appointments.CountDocumentsAsync(filter, cancellationToken: cancellationToken);
        return new PagedResult<Appointment>(documents.Select(AppointmentDocumentMapper.ToDomain).ToArray(), number, size, count);
    }

    public async Task<Doctor?> LockDoctorScheduleAsync(Guid doctorId, Guid clinicId, CancellationToken cancellationToken)
    {
        var session = _sessionAccessor.Current
            ?? throw new InvalidOperationException("A transaction is required to reserve a doctor's time slot.");
        var builder = Builders<DoctorDocument>.Filter;
        var filter = builder.Eq(doctor => doctor.Id, doctorId)
            & (builder.Eq(doctor => doctor.ClinicId, clinicId)
                | builder.Eq(doctor => doctor.ClinicId, null)
                | builder.ElemMatch(doctor => doctor.WorkSchedules,
                    schedule => schedule.ClinicId == clinicId && schedule.IsActive));

        // Different appointment inserts only conflict when both transactions write to the same doctor.
        var doctor = await _context.Doctors.FindOneAndUpdateAsync(session, filter,
            Builders<DoctorDocument>.Update.Inc("scheduleReservationVersion", 1L),
            new FindOneAndUpdateOptions<DoctorDocument> { ReturnDocument = ReturnDocument.After },
            cancellationToken: cancellationToken);
        return doctor is null ? null : DoctorDocumentMapper.ToDomain(doctor);
    }

    public async Task<bool> HasDoctorConflictAsync(
        Guid doctorId,
        DateTimeOffset startsAt,
        DateTimeOffset? endsAt,
        Guid? excludingAppointmentId,
        CancellationToken cancellationToken)
    {
        var requestedEnd = endsAt ?? startsAt.Add(Appointment.DefaultDuration);
        var builder = Builders<AppointmentDocument>.Filter;
        var filter = builder.And(
            builder.Eq(document => document.DoctorId, doctorId),
            builder.Ne(document => document.Status, nameof(AppointmentStatus.Cancelled)),
            builder.Lt(document => document.StartsAt, requestedEnd),
            builder.Or(
                builder.And(
                    builder.Eq(document => document.EndsAt, null),
                    builder.Gt(document => document.StartsAt, startsAt.Subtract(Appointment.DefaultDuration))),
                builder.Gt(document => document.EndsAt, startsAt)));

        if (excludingAppointmentId is not null)
        {
            filter &= builder.Ne(document => document.Id, excludingAppointmentId.Value);
        }

        if (_sessionAccessor.Current is { } session)
        {
            return await _context.Appointments.Find(session, filter).AnyAsync(cancellationToken);
        }

        return await _context.Appointments.Find(filter).AnyAsync(cancellationToken);
    }

    public async Task AddAsync(Appointment appointment, CancellationToken cancellationToken)
    {
        var document = AppointmentDocumentMapper.ToDocument(appointment);

        if (_sessionAccessor.Current is { } session)
        {
            await _context.Appointments.InsertOneAsync(session, document, cancellationToken: cancellationToken);
            return;
        }

        await _context.Appointments.InsertOneAsync(document, cancellationToken: cancellationToken);
    }

    public async Task ReplaceAsync(Appointment appointment, CancellationToken cancellationToken)
    {
        var document = AppointmentDocumentMapper.ToDocument(appointment);

        if (_sessionAccessor.Current is { } session)
        {
            await _context.Appointments.ReplaceOneAsync(session, current => current.Id == appointment.Id, document, cancellationToken: cancellationToken);
            return;
        }

        await _context.Appointments.ReplaceOneAsync(current => current.Id == appointment.Id, document, cancellationToken: cancellationToken);
    }
}
