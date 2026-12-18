using DentalManagement.Api.Extensions;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using DentalManagement.Application.Security;

namespace DentalManagement.Api.Endpoints;

public static class AuditLogEndpoints
{
    public static IEndpointRouteBuilder MapAuditLogEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/audit-logs")
            .WithTags("Audit logs")
            .RequireAuthorization(DefaultPermissions.Audit.Read)
            .RequireClinic();

        group.MapGet("", async (int? page, int? pageSize, string? operation, DateTimeOffset? from,
            DateTimeOffset? to, AuditLogService service, HttpContext context, CancellationToken ct) =>
        {
            if (!(page is null or >= 1) || !(pageSize is null or >= 1 and <= 100) ||
                ((long)(page ?? 1) - 1) * (pageSize ?? 20) > int.MaxValue ||
                operation?.Length is > 80 || from >= to)
                return Results.Problem(statusCode: 400, detail: "Tham số phân trang, hành động hoặc khoảng thời gian không hợp lệ.");

            context.Response.Headers.CacheControl = "private, no-store";
            return Results.Ok(await service.ListForClinicAsync(new PagedQuery(page ?? 1, pageSize ?? 20), operation, from, to, ct));
        }).WithName("ListClinicAuditLogs");

        return endpoints;
    }
}
