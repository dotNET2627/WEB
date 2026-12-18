using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Identity;

namespace DentalManagement.Application.Administration;

public sealed record AuditLogEntryDto(
    Guid Id,
    DateTimeOffset OccurredAt,
    Guid ActorId,
    string? ActorName,
    string? ActorEmail,
    IReadOnlyList<string> ActorRoles,
    string Operation,
    string Entity,
    Guid? EntityId,
    Guid? ClinicId,
    string? Reason,
    string? Before,
    string? After);

public sealed record AuditLookupItem(Guid Id, string Name);

public sealed record AuditLogPage(
    IReadOnlyList<AuditLogEntryDto> Items,
    int Page,
    int PageSize,
    long TotalCount,
    IReadOnlyList<AuditLookupItem> Roles,
    IReadOnlyList<AuditLookupItem> Clinics);

public sealed class AuditLogService(
    IAuditRepository audit, IUserRepository users, IRoleRepository roles, IClinicRepository clinics, ICurrentUser current)
{
    public Task<AuditLogPage> ListForClinicAsync(
        PagedQuery page, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct)
    {
        if (current.ClinicId is not { } clinicId || clinicId == Guid.Empty)
            return Task.FromResult(new AuditLogPage([], page.Page, page.PageSize, 0, [], []));

        return ListAsync(page, null, operation, from, to, ct, clinicId, users.ListIdsByClinicAsync(clinicId, ct));
    }

    public Task<AuditLogPage> ListAllAsync(
        PagedQuery page, Guid? actorId, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct) =>
        ListAsync(page, actorId, operation, from, to, ct, null, null);

    private async Task<AuditLogPage> ListAsync(
        PagedQuery page, Guid? actorId, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct,
        Guid? clinicId, Task<IReadOnlyList<Guid>>? staffIdsTask)
    {
        var staffIds = staffIdsTask is null ? null : await staffIdsTask;
        var result = await audit.ListAsync(page, actorId, operation, from, to, ct, clinicId, staffIds);

        var roleList = await roles.GetAllAsync(ct);
        var roleNames = roleList.ToDictionary(role => role.Id, role => role.Name);
        var clinicList = await clinics.GetAllAsync(activeOnly: false, ct);

        var actorIds = result.Items.Select(entry => entry.ActorId)
            .Where(id => id != Guid.Empty).Distinct().ToArray();
        var actors = actorIds.Length == 0
            ? Array.Empty<User>()
            : await users.GetByIdsAsync(actorIds, ct);
        var directory = actors.ToDictionary(user => user.Id);

        var items = result.Items.Select(entry =>
        {
            directory.TryGetValue(entry.ActorId, out var actor);
            return new AuditLogEntryDto(entry.Id, entry.OccurredAt, entry.ActorId,
                actor?.FullName, actor?.Email, ActorRoles(actor, clinicId, roleNames), entry.Operation, entry.Entity,
                entry.EntityId, entry.ClinicId, entry.Reason, entry.Before, entry.After);
        }).ToArray();

        return new AuditLogPage(items, result.Page, result.PageSize, result.TotalCount,
            roleList.Select(role => new AuditLookupItem(role.Id, role.Name)).ToArray(),
            clinicList.Select(clinic => new AuditLookupItem(clinic.Id, clinic.Name)).ToArray());
    }

    private static IReadOnlyList<string> ActorRoles(
        User? actor, Guid? clinicId, IReadOnlyDictionary<Guid, string> roleNames)
    {
        if (actor is null) return [];

        var inClinic = clinicId is { } id
            ? actor.Assignments.Where(assignment => assignment.ClinicId == id).ToArray()
            : [];
        var selected = inClinic.Length > 0 ? inClinic : actor.Assignments.ToArray();
        return selected
            .Select(assignment => roleNames.GetValueOrDefault(assignment.RoleId))
            .Where(name => !string.IsNullOrWhiteSpace(name))
            .Select(name => name!)
            .Distinct()
            .Order(StringComparer.Ordinal)
            .ToArray();
    }
}
