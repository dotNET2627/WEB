using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Auditing;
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
    string? After,
    string? PatientName,
    string? PatientCode,
    string? EntityName);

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

        var canReadPatients = clinicId.HasValue && current.HasPermission(DefaultPermissions.Patients.Read);
        var canReadInvoices = clinicId.HasValue && current.HasPermission(DefaultPermissions.Invoices.Read);
        var canReadDoctors = clinicId.HasValue && current.HasPermission(DefaultPermissions.Doctors.Read);
        var items = result.Items.Select(entry =>
        {
            directory.TryGetValue(entry.ActorId, out var actor);
            var inScope = clinicId.HasValue && (entry.ClinicId is null || entry.ClinicId == clinicId);
            var showPatient = inScope && canReadPatients && entry.Entity == "patient" && entry.EntityId.HasValue;
            var target = entry.Entity switch
            {
                "clinic" => entry.EntityName,
                _ when !inScope => null,
                "patient" when showPatient => entry.EntityName,
                "treatment_progress" or "treatment_plan" when canReadPatients => entry.EntityName,
                "invoice" when canReadInvoices => entry.EntityName,
                "receipt" or "bank_transfer" when canReadInvoices => entry.EntityName ?? SnapshotName(entry),
                "doctor" when canReadDoctors => entry.EntityName,
                "employee" when current.HasPermission(DefaultPermissions.System.ManageSettings) => entry.EntityName,
                "staff" or "user" => entry.EntityName ?? (entry.EntityId == entry.ActorId ? actor?.FullName : null),
                "role" or "payroll_period" or "bonus" or "service" or "services" or "auditLogs"
                    => entry.EntityName ?? SnapshotName(entry),
                _ => null
            };
            return new AuditLogEntryDto(entry.Id, entry.OccurredAt, entry.ActorId,
                actor?.FullName, actor?.Email, ActorRoles(actor, clinicId, roleNames), entry.Operation, entry.Entity,
                entry.EntityId, entry.ClinicId, entry.Reason, entry.Before, entry.After,
                showPatient ? target : null, showPatient ? entry.PatientCode : null, target);
        }).ToArray();

        return new AuditLogPage(items, result.Page, result.PageSize, result.TotalCount,
            roleList.Select(role => new AuditLookupItem(role.Id, role.Name)).ToArray(),
            clinicList.Select(clinic => new AuditLookupItem(clinic.Id, clinic.Name)).ToArray());
    }

    // Some events refer to a deleted record or a whole batch. Only read known display fields.
    private static string? SnapshotName(AuditEntry entry)
    {
        foreach (var snapshot in new[] { entry.After, entry.Before })
        {
            if (string.IsNullOrWhiteSpace(snapshot)) continue;
            try
            {
                using var json = JsonDocument.Parse(snapshot);
                var root = json.RootElement;
                if (root.ValueKind != JsonValueKind.Object) continue;
                string? Text(string key) => root.TryGetProperty(key, out var field) && field.ValueKind == JsonValueKind.String
                    ? field.GetString() : null;
                int? Count(string key) => root.TryGetProperty(key, out var field) && field.ValueKind == JsonValueKind.Number
                    && field.TryGetInt32(out var count) ? count : null;
                var name = entry.Entity switch
                {
                    "role" => Text("Name"),
                    "bonus" or "payroll_period" => Text("Period"),
                    "bank_transfer" => Text("Id"),
                    "service" or "services" when (Count("Count") ?? Count("TotalRows")) is int rows
                        => $"Bảng giá · {rows} dịch vụ",
                    "auditLogs" when Count("Count") is int count => $"Bản xuất · {count} dòng",
                    "receipt" => ReceiptName(root),
                    _ => null
                };
                if (!string.IsNullOrWhiteSpace(name)) return name;
            }
            catch (JsonException) { /* Older events may contain plain text instead of JSON. */ }
        }
        return null;
    }

    private static string? ReceiptName(JsonElement snapshot)
    {
        DateTimeOffset? paidAt = null;
        decimal total = 0;
        void AddPayment(JsonElement payment)
        {
            if (payment.ValueKind != JsonValueKind.Object ||
                !payment.TryGetProperty("Amount", out var amount) || amount.ValueKind != JsonValueKind.Number ||
                !amount.TryGetDecimal(out var value)) return;
            total += value;
            if (payment.TryGetProperty("PaidAt", out var date) && date.ValueKind == JsonValueKind.String &&
                date.TryGetDateTimeOffset(out var time)) paidAt ??= time;
        }

        if (snapshot.TryGetProperty("Invoices", out var invoices) && invoices.ValueKind == JsonValueKind.Array)
            foreach (var invoice in invoices.EnumerateArray())
                if (invoice.ValueKind == JsonValueKind.Object && invoice.TryGetProperty("Payment", out var payment))
                    AddPayment(payment);
        if (snapshot.TryGetProperty("Unallocated", out var extra)) AddPayment(extra);
        if (paidAt is null) return null;
        var money = total.ToString("N0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
        return $"{paidAt.Value.ToOffset(TimeSpan.FromHours(7)):dd/MM/yyyy} · {money} ₫";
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
