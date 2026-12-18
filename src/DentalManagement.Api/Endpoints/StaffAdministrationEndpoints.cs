using DentalManagement.Api.Common;
using DentalManagement.Api.Filters;
using DentalManagement.Api.Security;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class StaffAdministrationEndpoints
{
    public static IEndpointRouteBuilder MapStaffAdministrationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var admin = endpoints.MapGroup("/api/v1/admin").WithTags("Staff administration")
            .RequireAuthorization(PermissionAuthorizationHandler.SuperAdminPolicy);

        var staff = admin.MapGroup("").RequireAuthorization(DefaultPermissions.System.ManageSettings);
        staff.MapGet("/users", async (int? page, int? pageSize, string? search, Guid? clinicId, Guid? roleId, bool? isActive,
            StaffAdministration service, CancellationToken ct) =>
        {
            if (!(ValidPaging(page, pageSize) && search?.Length is null or <= 200))
                return Results.Problem(statusCode: 400, detail: "Tham số phân trang hoặc tìm kiếm không hợp lệ.");
            return Results.Ok(await service.ListAsync(new(page ?? 1, pageSize ?? 20), search, clinicId, roleId, isActive, ct));
        });
        staff.MapGet("/users/{id:guid}", async (Guid id, StaffAdministration service, CancellationToken ct) =>
            await service.GetAsync(id, ct) is { } user ? Results.Ok(user) : Results.NotFound());
        staff.MapGet("/roles", async (StaffAdministration service, CancellationToken ct) =>
            Results.Ok(new { roles = await service.GetRolesAsync(ct), permissions = DefaultPermissions.All }));
        staff.MapGet("/staff-clinics", async (IClinicRepository clinics, CancellationToken ct) =>
            Results.Ok((await clinics.GetAllAsync(activeOnly: false, ct)).OrderBy(clinic => clinic.Name)
                .Select(clinic => new { clinic.Id, clinic.Name, clinic.IsActive })));

        var writes = staff.MapGroup("").RequireRateLimiting("credential-write").AddEndpointFilter<AdminPasswordFilter>();
        writes.MapPost("/users", async (CreateStaff request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
            ToCreated(await service.CreateAsync(request, IpAddress(context), ct), "/api/v1/admin/users"));
        writes.MapPut("/users/{id:guid}/profile",
            async (Guid id, EditStaffProfile request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.EditProfileAsync(id, request, IpAddress(context), ct)));
        writes.MapPut("/users/{id:guid}/assignments",
            async (Guid id, SaveStaffAssignments request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.SaveAssignmentsAsync(id, request, IpAddress(context), ct)));
        writes.MapPatch("/users/{id:guid}/toggle-status",
            async (Guid id, SetStaffStatus request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.SetStatusAsync(id, request, IpAddress(context), ct)));
        writes.MapPost("/users/{id:guid}/unlock",
            async (Guid id, StaffChangeReason request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.UnlockAsync(id, request.Reason, IpAddress(context), ct)));
        writes.MapPost("/roles", async (CreateStaffRole request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
            ToCreated(await service.CreateRoleAsync(request, IpAddress(context), ct), "/api/v1/admin/roles"));
        writes.MapPut("/roles/{id:guid}",
            async (Guid id, UpdateStaffRole request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.UpdateRoleAsync(id, request, IpAddress(context), ct)));
        writes.MapDelete("/roles/{id:guid}",
            async (Guid id, [FromBody] DeleteStaffRole request, StaffAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.DeleteRoleAsync(id, request, IpAddress(context), ct)));

        var audit = admin.MapGroup("/audit-logs").RequireAuthorization(DefaultPermissions.System.ViewReports);
        audit.MapGet("", async (int? page, int? pageSize, Guid? actorId, string? operation, DateTimeOffset? from,
            DateTimeOffset? to, AuditLogService service, HttpContext context, CancellationToken ct) =>
        {
            if (!ValidPaging(page, pageSize) || !new AuditFilter(actorId, operation, from, to).IsValid)
                return Results.Problem(statusCode: 400, detail: "Tham số phân trang, hành động hoặc khoảng thời gian không hợp lệ.");

            context.Response.Headers.CacheControl = "private, no-store";
            return Results.Ok(await service.ListAllAsync(new PagedQuery(page ?? 1, pageSize ?? 20),
                actorId, operation, from, to, ct));
        });
        audit.MapGet("/security-alerts", async (AuditReview review, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            return Results.Ok(await review.AlertsAsync(ct));
        });
        audit.MapPost("/export", async (AuditFilter filter, AuditReview review, HttpContext context, CancellationToken ct) =>
        {
            var export = await review.ExportAsync(filter, IpAddress(context), ct);
            if (export.IsFailure) return ToProblem(export.Error!);

            context.Response.Headers.CacheControl = "private, no-store";
            return Results.File(AuditCsv.Encode(export.Value!), "text/csv; charset=utf-8", "audit-logs.csv");
        }).RequireRateLimiting("credential-write").AddEndpointFilter<AdminPasswordFilter>();

        return endpoints;
    }

    private static bool ValidPaging(int? page, int? pageSize) => page is null or >= 1 &&
        pageSize is null or >= 1 and <= 100 && ((long)(page ?? 1) - 1) * (pageSize ?? 20) <= int.MaxValue;

    private static string? IpAddress(HttpContext context) => context.Connection.RemoteIpAddress?.ToString();

    private static IResult ToCreated(Result<Guid> result, string path) =>
        result.IsSuccess ? Results.Created($"{path}/{result.Value}", new { id = result.Value }) : ToProblem(result.Error!);

    private static IResult ToResponse(Result result) => result.IsSuccess ? Results.NoContent() : ToProblem(result.Error!);

    private static IResult ToProblem(Error error)
    {
        var status = error.Code switch
        {
            "staff.not_found" or "role.not_found" => 404,
            "staff.protected" or "role.protected" => 403,
            "staff.duplicate" or "role.duplicate" or "role.in_use" => 409,
            _ => 400
        };
        return Results.Problem(statusCode: status, title: error.Code, detail: error.Message);
    }

    public sealed record StaffChangeReason(string? Reason);
}
