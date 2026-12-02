namespace DentalManagement.Domain.Auditing;

public sealed record AuditEntry(
    Guid Id, DateTimeOffset OccurredAt, Guid ActorId, string? IpAddress,
    string Operation, string Entity, Guid? EntityId, string? Reason,
    string? Before, string? After, Guid? ClinicId = null);
