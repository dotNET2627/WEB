using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Patients;
using DentalManagement.Domain.Auditing;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoAuditRepository(MongoDatabaseContext database, MongoSessionAccessor sessions) : IAuditRepository
{
    public Task AppendAsync(AuditEntry entry, CancellationToken ct)
    {
        var document = new AuditDocument
        {
            Id = entry.Id,
            CreatedAt = entry.OccurredAt,
            UpdatedAt = entry.OccurredAt,
            ActorId = entry.ActorId,
            IpAddress = entry.IpAddress,
            Operation = entry.Operation,
            Entity = entry.Entity,
            EntityId = entry.EntityId,
            EntityName = entry.EntityName,
            ClinicId = entry.ClinicId,
            Reason = entry.Reason,
            Before = entry.Before,
            After = entry.After
        };
        return sessions.Current is { } session
            ? database.AuditLogs.InsertOneAsync(session, document, cancellationToken: ct)
            : database.AuditLogs.InsertOneAsync(document, cancellationToken: ct);
    }

    public async Task<PagedResult<AuditEntry>> ListAsync(
        PagedQuery page, Guid? actorId, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct,
        Guid? clinicId = null, IReadOnlyCollection<Guid>? clinicActorIds = null)
    {
        var builder = Builders<AuditDocument>.Filter;
        var filter = builder.Empty;
        if (actorId.HasValue) filter &= builder.Eq(entry => entry.ActorId, actorId.Value);
        if (!string.IsNullOrWhiteSpace(operation)) filter &= builder.Eq(entry => entry.Operation, operation);
        if (from.HasValue) filter &= builder.Gte(entry => entry.CreatedAt, from.Value.ToUniversalTime());
        if (to.HasValue) filter &= builder.Lt(entry => entry.CreatedAt, to.Value.ToUniversalTime());
        if (clinicId.HasValue)
        {
            var clinicScope = builder.Eq(entry => entry.ClinicId, clinicId.Value);
            if (clinicActorIds is { Count: > 0 })
                clinicScope |= builder.In(entry => entry.ActorId, clinicActorIds);
            filter &= clinicScope;
        }

        var count = await database.AuditLogs.CountDocumentsAsync(filter, cancellationToken: ct);
        var documents = await database.AuditLogs.Find(filter).SortByDescending(entry => entry.CreatedAt)
            .ThenByDescending(entry => entry.Id).Skip((page.Page - 1) * page.PageSize).Limit(page.PageSize).ToListAsync(ct);
        IEnumerable<Guid> TargetIds(params string[] types) =>
            documents.Where(e => types.Contains(e.Entity)).Select(e => e.EntityId).OfType<Guid>();

        var doctors = await Lookup(database.Doctors, TargetIds("doctor"),
            d => new StaffLink(d.Id, d.UserId, null), row => row.Id, row => row, ct, d => !clinicId.HasValue || d.ClinicId == clinicId);
        var bonuses = await Lookup(database.StaffBonuses, TargetIds("bonus"),
            b => new StaffLink(b.Id, b.UserId, b.Period), row => row.Id, row => row, ct);
        var staffIds = documents.Select(e => e.ActorId).Concat(TargetIds("staff", "user"))
            .Concat(doctors.Values.Select(d => d.UserId)).Concat(bonuses.Values.Select(b => b.UserId));
        var staff = await Names(database.Users, staffIds, u => new NamedId(u.Id, u.FullName), ct);
        var services = await Names(database.Services, TargetIds("service", "services"), s => new NamedId(s.Id, s.Name), ct);
        var clinics = await Names(database.Clinics, documents.Select(e => e.ClinicId).OfType<Guid>().Concat(TargetIds("clinic")),
            c => new NamedId(c.Id, c.Name), ct);
        var progress = await ProgressRows(TargetIds("treatment_progress"), clinicId, ct);
        var patients = await PatientIdentities(TargetIds("patient").Concat(progress.Values.Select(p => p.PatientId)), clinicId, ct);
        var roles = await Names(database.Roles, TargetIds("role"), r => new NamedId(r.Id, r.Name), ct);
        var invoices = await Names(database.Invoices, TargetIds("invoice", "bank_transfer"), i => new NamedId(i.Id, i.InvoiceNumber), ct, i => !clinicId.HasValue || i.ClinicId == clinicId);
        var plans = await Names(database.TreatmentPlans, TargetIds("treatment_plan"), p => new NamedId(p.Id, p.Name), ct, p => !clinicId.HasValue || p.ClinicId == clinicId);

        string? ProgressName(Guid id)
        {
            if (!progress.TryGetValue(id, out var row)) return null;
            var patient = patients.GetValueOrDefault(row.PatientId);
            return patient is null ? $"Ngày {row.Date:dd/MM/yyyy}" : $"{patient.Name} · {row.Date:dd/MM/yyyy}";
        }

        string? StaffName(Guid id) => clinicActorIds is null || clinicActorIds.Contains(id)
            ? staff.GetValueOrDefault(id) : null;


        var entries = documents.Select(entry => new AuditEntry(entry.Id, entry.CreatedAt, entry.ActorId,
            entry.IpAddress, entry.Operation, entry.Entity, entry.EntityId, entry.Reason, entry.Before,
            entry.After, entry.ClinicId)
        {
            ActorName = staff.GetValueOrDefault(entry.ActorId),
            ClinicName = clinics.GetValueOrDefault(entry.ClinicId.GetValueOrDefault()),
            PatientCode = entry.Entity == "patient" && entry.EntityId is Guid patientId
                ? patients.GetValueOrDefault(patientId)?.Code : null,
            EntityName = entry.EntityId is not Guid id ? null : entry.Entity switch
            {
                "patient" => patients.GetValueOrDefault(id)?.Name,
                "employee" => entry.EntityName,
                "staff" or "user" => id == entry.ActorId || (clinicId.HasValue && entry.ClinicId == clinicId)
                    ? staff.GetValueOrDefault(id) : StaffName(id),
                "doctor" when doctors.TryGetValue(id, out var doctor) => staff.GetValueOrDefault(doctor.UserId),
                "bonus" when bonuses.TryGetValue(id, out var bonus) && StaffName(bonus.UserId) is string employee
                    => $"{employee} · {bonus.Period}",
                "service" or "services" => services.GetValueOrDefault(id),
                "treatment_progress" => ProgressName(id),
                "clinic" => clinics.GetValueOrDefault(id),
                "role" => roles.GetValueOrDefault(id),
                "invoice" or "bank_transfer" => invoices.GetValueOrDefault(id),
                "treatment_plan" => entry.EntityName ?? plans.GetValueOrDefault(id),
                _ => null
            }
        }).ToArray();
        return new(entries, page.Page, page.PageSize, count);
    }

    private sealed record StaffLink(Guid Id, Guid UserId, string? Period);
    private sealed record ProgressRow(Guid Id, Guid PatientId, DateOnly Date);

    private async Task<Dictionary<Guid, ProgressRow>> ProgressRows(IEnumerable<Guid> ids, Guid? clinicId, CancellationToken ct)
    {
        var keys = ids.Distinct().ToArray();
        if (keys.Length == 0 || clinicId is not Guid clinic) return [];
        var collection = database.Database.GetCollection<TreatmentProgressEntry>(MongoTreatmentProgressRepository.Collection);
        var rows = await collection.Find(p => p.ClinicId == clinic && keys.Contains(p.Id))
            .Project(p => new ProgressRow(p.Id, p.PatientId, p.Date)).ToListAsync(ct);
        return rows.ToDictionary(p => p.Id);
    }

    private sealed record PatientIdentity(Guid Id, string Name, string? Code);

    private async Task<Dictionary<Guid, PatientIdentity>> PatientIdentities(
        IEnumerable<Guid> ids, Guid? clinicId, CancellationToken ct)
    {
        var keys = ids.Where(id => id != Guid.Empty).Distinct().ToArray();
        if (keys.Length == 0) return [];

        var builder = Builders<PatientDocument>.Filter;
        var filter = builder.In(p => p.Id, keys) & builder.Ne(p => p.IsDeleted, true);
        if (clinicId is Guid branch)
            filter &= builder.ElemMatch(p => p.Clinics, membership => membership.ClinicId == branch);

        var patients = await database.Patients.Find(filter)
            .Project(p => new PatientIdentity(p.Id, p.FullName, p.PatientCode))
            .ToListAsync(ct);
        return patients.ToDictionary(p => p.Id);
    }

    private sealed record NamedId(Guid Id, string Name);

    private static Task<Dictionary<Guid, string>> Names<T>(IMongoCollection<T> collection, IEnumerable<Guid> ids,
        System.Linq.Expressions.Expression<Func<T, NamedId>> projection, CancellationToken ct,
        System.Linq.Expressions.Expression<Func<T, bool>>? scope = null) where T : MongoDocument =>
        Lookup(collection, ids, projection, row => row.Id, row => row.Name, ct, scope);

    private static async Task<Dictionary<Guid, TResult>> Lookup<T, TRow, TResult>(IMongoCollection<T> collection, IEnumerable<Guid> ids,
        System.Linq.Expressions.Expression<Func<T, TRow>> projection, Func<TRow, Guid> key, Func<TRow, TResult> value, CancellationToken ct,
        System.Linq.Expressions.Expression<Func<T, bool>>? scope = null) where T : MongoDocument
    {
        var keys = ids.Where(id => id != Guid.Empty).Distinct().ToArray();
        if (keys.Length == 0) return [];
        var filter = Builders<T>.Filter.In(row => row.Id, keys);
        if (scope != null) filter &= Builders<T>.Filter.Where(scope);
        var rows = await collection.Find(filter).Project(projection).ToListAsync(ct);
        return rows.ToDictionary(key, value);
    }

    public async Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct)
    {
        var failedLogins = database.AuditLogs.Aggregate()
            .Match(entry => entry.CreatedAt >= since && entry.Operation == "auth.login_failed" && entry.IpAddress != null)
            .Group(entry => entry.IpAddress, group => new
            {
                IpAddress = group.Key,
                Count = group.Count(),
                LastSeenAt = group.Max(entry => entry.CreatedAt)
            })
            .Match(row => row.Count >= 5)
            .SortByDescending(row => row.LastSeenAt).Limit(50).ToListAsync(ct);

        var recordReads = database.AuditLogs.Aggregate()
            .Match(entry => entry.CreatedAt >= since && entry.Operation == "patient.read_detail")
            .Group(entry => new { entry.ActorId, entry.ClinicId, entry.EntityId }, group => new
            {
                Author = group.Key,
                LastSeenAt = group.Max(entry => entry.CreatedAt)
            })
            .Group(row => new { row.Author.ActorId, row.Author.ClinicId }, group => new
            {
                Author = group.Key,
                Count = group.Count(),
                LastSeenAt = group.Max(row => row.LastSeenAt)
            })
            .Match(row => row.Count >= 30)
            .SortByDescending(row => row.LastSeenAt).Limit(50).ToListAsync(ct);

        await Task.WhenAll(failedLogins, recordReads);
        return failedLogins.Result.Select(row => new SecurityAuditAlert("auth.login_failed", null, null, row.IpAddress, row.Count, row.LastSeenAt))
            .Concat(recordReads.Result.Select(row => new SecurityAuditAlert("patient.read_detail",
                row.Author.ActorId, row.Author.ClinicId, null, row.Count, row.LastSeenAt)))
            .OrderByDescending(row => row.LastSeenAt).Take(50).ToArray();
    }
}
