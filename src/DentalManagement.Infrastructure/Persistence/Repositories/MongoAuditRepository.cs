using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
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

        var staff = await Names(database.Users, documents.Select(e => e.ActorId).Concat(TargetIds("staff", "user")),
            u => new NamedId(u.Id, u.FullName), ct);
        var clinics = await Names(database.Clinics, documents.Select(e => e.ClinicId).OfType<Guid>().Concat(TargetIds("clinic")),
            c => new NamedId(c.Id, c.Name), ct);
        var patients = await Names(database.Patients, TargetIds("patient"), p => new NamedId(p.Id, p.FullName), ct);
        var roles = await Names(database.Roles, TargetIds("role"), r => new NamedId(r.Id, r.Name), ct);
        var invoices = await Names(database.Invoices, TargetIds("invoice", "bank_transfer"), i => new NamedId(i.Id, i.InvoiceNumber), ct);
        var plans = await Names(database.TreatmentPlans, TargetIds("treatment_plan"), p => new NamedId(p.Id, p.Name), ct);
        var entries = documents.Select(entry => new AuditEntry(entry.Id, entry.CreatedAt, entry.ActorId,
            entry.IpAddress, entry.Operation, entry.Entity, entry.EntityId, entry.Reason, entry.Before,
            entry.After, entry.ClinicId)
        {
            ActorName = staff.GetValueOrDefault(entry.ActorId),
            ClinicName = clinics.GetValueOrDefault(entry.ClinicId.GetValueOrDefault()),
            EntityName = entry.EntityId is not Guid id ? null : entry.Entity switch
            {
                "patient" => patients.GetValueOrDefault(id),
                "staff" or "user" => staff.GetValueOrDefault(id),
                "clinic" => clinics.GetValueOrDefault(id),
                "role" => roles.GetValueOrDefault(id),
                "invoice" or "bank_transfer" => invoices.GetValueOrDefault(id),
                "treatment_plan" => plans.GetValueOrDefault(id),
                _ => null
            }
        }).ToArray();
        return new(entries, page.Page, page.PageSize, count);
    }

    private sealed record NamedId(Guid Id, string Name);

    private static async Task<Dictionary<Guid, string>> Names<T>(IMongoCollection<T> collection, IEnumerable<Guid> ids,
        System.Linq.Expressions.Expression<Func<T, NamedId>> projection, CancellationToken ct) where T : MongoDocument
    {
        var keys = ids.Where(id => id != Guid.Empty).Distinct().ToArray();
        if (keys.Length == 0) return [];
        var rows = await collection.Find(Builders<T>.Filter.In(row => row.Id, keys)).Project(projection).ToListAsync(ct);
        return rows.ToDictionary(row => row.Id, row => row.Name);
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
