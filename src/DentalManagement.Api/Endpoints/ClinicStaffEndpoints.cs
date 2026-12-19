using DentalManagement.Api.Extensions;
using DentalManagement.Api.Filters;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;

namespace DentalManagement.Api.Endpoints;

public static class ClinicStaffEndpoints
{
    public static IEndpointRouteBuilder MapClinicStaffEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/clinic/staff-users")
            .WithTags("Clinic staff administration")
            .RequireAuthorization(DefaultPermissions.System.ManageSettings)
            .RequireClinic();

        group.MapGet("", async (int? page, int? pageSize, string? search, Guid? roleId, bool? isActive,
            ClinicStaffAdministration service, ICurrentUser current, CancellationToken ct) =>
        {
            if (!ValidPaging(page, pageSize) || search is { Length: > 200 })
                return Results.Problem(statusCode: 400, detail: "Tham số phân trang hoặc tìm kiếm không hợp lệ.");
            return Results.Ok(await service.ListAsync(
                current.ClinicId!.Value, new(page ?? 1, pageSize ?? 20), search, roleId, isActive, ct));
        });

        group.MapGet("/roles", async (ClinicStaffAdministration service, CancellationToken ct) =>
            Results.Ok(await service.RolesAsync(ct)));

        var writes = group.MapGroup("").RequireRateLimiting("credential-write").AddEndpointFilter<AdminPasswordFilter>();
        writes.MapPut("/{id:guid}/roles",
            async (Guid id, SetClinicStaffRoles request, ClinicStaffAdministration service, ICurrentUser current,
                HttpContext context, CancellationToken ct) =>
                ToResponse(await service.SetRolesAsync(current.ClinicId!.Value, id, request, IpAddress(context), ct)));
        writes.MapDelete("/{id:guid}",
            async (Guid id, [Microsoft.AspNetCore.Mvc.FromBody] ClinicStaffReason request, ClinicStaffAdministration service,
                ICurrentUser current, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.RemoveAsync(current.ClinicId!.Value, id, request, IpAddress(context), ct)));

        var profiles = endpoints.MapGroup("/api/v1/clinic/employees")
            .WithTags("Clinic employees")
            .RequireAuthorization(DefaultPermissions.System.ManageSettings)
            .RequireClinic();
        profiles.MapGet("", async (int? page, int? pageSize, string? search, bool? isActive,
            EmployeeDirectory directory, CancellationToken ct) =>
        {
            if (!ValidPaging(page, pageSize) || search is { Length: > 200 })
                return Results.Problem(statusCode: 400, detail: "Tham số phân trang hoặc tìm kiếm không hợp lệ.");
            return Results.Ok(await directory.ListAsync(new(page ?? 1, pageSize ?? 20), search, isActive, ct));
        });
        profiles.MapPost("", async (SaveEmployee request, EmployeeDirectory directory, HttpContext context, CancellationToken ct) =>
            ToResponse(await directory.SaveAsync(null, request, IpAddress(context), ct)));
        profiles.MapPut("/{id:guid}", async (Guid id, SaveEmployee request, EmployeeDirectory directory,
            HttpContext context, CancellationToken ct) =>
            ToResponse(await directory.SaveAsync(id, request, IpAddress(context), ct)));

        return endpoints;
    }

    private static string? IpAddress(HttpContext context) => context.Connection.RemoteIpAddress?.ToString();

    private static bool ValidPaging(int? page, int? pageSize) =>
        (page is null or >= 1) && (pageSize is null or >= 1 and <= 100) &&
        ((long)(page ?? 1) - 1) * (pageSize ?? 20) <= int.MaxValue;

    private static IResult ToResponse(Result result)
    {
        if (result.IsSuccess) return Results.NoContent();
        var status = result.Error!.Code switch
        {
            "staff.not_found" or "employee.not_found" => 404,
            "staff.protected" => 403,
            _ => 400
        };
        return Results.Problem(statusCode: status, title: result.Error.Code, detail: result.Error.Message);
    }
}
