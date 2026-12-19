namespace DentalManagement.Domain.Auditing;

public sealed record AuditEntry(
    Guid Id, DateTimeOffset OccurredAt, Guid ActorId, string? IpAddress,
    string Operation, string Entity, Guid? EntityId, string? Reason,
    string? Before, string? After, Guid? ClinicId = null)
{
    public string? ActorName { get; init; }
    public string? EntityName { get; init; }
    public string? PatientCode { get; init; }
    public string? ClinicName { get; init; }
}
