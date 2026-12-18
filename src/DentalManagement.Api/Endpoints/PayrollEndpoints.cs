using DentalManagement.Api.Filters;
using DentalManagement.Api.Security;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class PayrollEndpoints
{
    public static IEndpointRouteBuilder MapPayrollEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var admin = endpoints.MapGroup("/api/v1/admin/payroll").WithTags("Payroll administration")
            .RequireAuthorization(PermissionAuthorizationHandler.SuperAdminPolicy);

        admin.MapGet("/salaries", async (int? page, int? pageSize, string? search, PayrollAdministration service, CancellationToken ct) =>
        {
            if (!ValidPaging(page, pageSize) || search is { Length: > 200 })
                return Results.Problem(statusCode: 400, detail: "Tham số phân trang hoặc tìm kiếm không hợp lệ.");
            return Results.Ok(await service.ListSalariesAsync(new(page ?? 1, pageSize ?? 20), search, ct));
        });
        admin.MapGet("/bonuses", async (int? page, int? pageSize, string? search, PayrollAdministration service, CancellationToken ct) =>
        {
            if (!ValidPaging(page, pageSize) || search is { Length: > 200 })
                return Results.Problem(statusCode: 400, detail: "Tham số phân trang hoặc tìm kiếm không hợp lệ.");
            return Results.Ok(await service.ListBonusesAsync(new(page ?? 1, pageSize ?? 20), search, ct));
        });

        var writes = admin.MapGroup("").RequireRateLimiting("credential-write").AddEndpointFilter<AdminPasswordFilter>();
        writes.MapPut("/salaries/{userId:guid}",
            async (Guid userId, SetStaffSalary request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.SetSalaryAsync(userId, request, IpAddress(context), ct)));
        writes.MapPost("/bonuses",
            async (UpsertStaffBonus request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
            {
                var result = await service.CreateBonusAsync(request, IpAddress(context), ct);
                return result.IsSuccess
                    ? Results.Created($"/api/v1/admin/payroll/bonuses/{result.Value}", new { id = result.Value })
                    : ToResponse(result);
            });
        writes.MapPut("/bonuses/{id:guid}",
            async (Guid id, UpdateStaffBonus request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.UpdateBonusAsync(id, request, IpAddress(context), ct)));
        writes.MapDelete("/bonuses/{id:guid}",
            async (Guid id, [FromBody] PayrollDeleteReason request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.DeleteBonusAsync(id, request, IpAddress(context), ct)));

        return endpoints;
    }

    private static bool ValidPaging(int? page, int? pageSize) =>
        page is null or >= 1 && pageSize is null or >= 1 and <= 100 &&
        ((long)(page ?? 1) - 1) * (pageSize ?? 20) <= int.MaxValue;

    private static string? IpAddress(HttpContext context) => context.Connection.RemoteIpAddress?.ToString();

    private static IResult ToResponse(Result result)
    {
        if (result.IsSuccess) return Results.NoContent();
        var status = result.Error!.Code switch
        {
            "payroll.not_found" => 404,
            _ => 400
        };
        return Results.Problem(statusCode: status, title: result.Error.Code, detail: result.Error.Message);
    }
}
