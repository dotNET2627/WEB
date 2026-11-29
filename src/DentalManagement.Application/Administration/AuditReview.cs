using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Administration;

public sealed record AuditFilter(Guid? ActorId, string? Operation, DateTimeOffset? From, DateTimeOffset? To)
{
    public bool IsValid => Operation?.Length is null or <= 80 && !(From >= To);
}

public sealed class AuditReview(IAuditRepository audit, ICurrentUser current, IClock clock)
{
    private const int ExportLimit = 5_000;

    public Task<IReadOnlyList<SecurityAuditAlert>> AlertsAsync(CancellationToken ct) =>
        audit.FindAlertsAsync(clock.UtcNow.AddMinutes(-15).ToUniversalTime(), ct);

    public async Task<Result<IReadOnlyCollection<AuditEntry>>> ExportAsync(AuditFilter filter, string? ipAddress, CancellationToken ct)
    {
        if (!filter.IsValid)
            return Result<IReadOnlyCollection<AuditEntry>>.Failure("audit.invalid_filter", "Hành động hoặc khoảng thời gian không hợp lệ.");

        var now = clock.UtcNow;
        var result = await audit.ListAsync(new(1, ExportLimit + 1), filter.ActorId, filter.Operation,
            filter.From, filter.To ?? now, ct);
        if (result.TotalCount > ExportLimit || result.Items.Count > ExportLimit)
            return Result<IReadOnlyCollection<AuditEntry>>.Failure("audit.export_limit", "Chọn khoảng thời gian hẹp hơn để xuất tối đa 5.000 bản ghi.");

        var selection = JsonSerializer.Serialize(new { filter.ActorId, filter.Operation, filter.From, filter.To, Count = result.Items.Count });
        await audit.AppendAsync(new(Guid.NewGuid(), now, current.UserId!.Value, ipAddress,
            "audit.export", "auditLogs", null, null, null, selection, current.ClinicId), ct);

        return Result<IReadOnlyCollection<AuditEntry>>.Success(result.Items);
    }
}
