using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IAuditRepository
{
    Task AppendAsync(AuditEntry entry, CancellationToken ct);
    Task<PagedResult<AuditEntry>> ListAsync(PagedQuery page, Guid? actorId, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct, Guid? clinicId = null, IReadOnlyCollection<Guid>? clinicActorIds = null);
    Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct);
}

public sealed record SecurityAuditAlert(string Kind, Guid? ActorId, Guid? ClinicId, string? IpAddress, int Count, DateTimeOffset LastSeenAt);
