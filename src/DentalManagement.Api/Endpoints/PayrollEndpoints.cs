using DentalManagement.Api.Filters;
using DentalManagement.Api.Security;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Payroll;

namespace DentalManagement.Api.Endpoints;

public static class PayrollEndpoints
{
    public static IEndpointRouteBuilder MapPayrollEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var admin = endpoints.MapGroup("/api/v1/admin/payroll").WithTags("Payroll administration")
            .RequireAuthorization(PermissionAuthorizationHandler.SuperAdminPolicy);

        admin.MapGet("/salaries", async (int? page, int? pageSize, string? search, string? period,
            PayrollAdministration service, CancellationToken ct) =>
        {
            var normalizedPeriod = Normalize(period);
            if (!ValidPaging(page, pageSize) || search is { Length: > 200 } ||
                normalizedPeriod is not null && !PeriodFormat.IsMatch(normalizedPeriod))
                return Invalid("Tham số phân trang, tìm kiếm hoặc kỳ lương không hợp lệ.");
            return Results.Ok(await service.ListSalariesAsync(new(page ?? 1, pageSize ?? 20), search, normalizedPeriod, ct));
        });
        admin.MapGet("/salaries/{userId:guid}/history", async (Guid userId, PayrollAdministration service, CancellationToken ct) =>
        {
            var result = await service.SalaryHistoryAsync(userId, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        });
        admin.MapGet("/bonuses", async (int? page, int? pageSize, string? search, string? period, string? status,
            string? category, PayrollAdministration service, CancellationToken ct) =>
        {
            var normalizedPeriod = Normalize(period);
            var normalizedStatus = Normalize(status);
            var normalizedCategory = Normalize(category);
            if (!ValidPaging(page, pageSize) || search is { Length: > 200 } ||
                normalizedPeriod is not null && !PeriodFormat.IsMatch(normalizedPeriod) ||
                normalizedStatus is not null && !BonusStatusToken.IsValid(normalizedStatus) ||
                normalizedCategory is not null && !BonusCategoryToken.IsValid(normalizedCategory))
                return Invalid("Tham số phân trang, tìm kiếm, kỳ, trạng thái hoặc loại thưởng không hợp lệ.");
            return Results.Ok(await service.ListBonusesAsync(
                new(page ?? 1, pageSize ?? 20), search, normalizedPeriod, normalizedStatus, normalizedCategory, ct));
        });
        admin.MapGet("/periods", async (int? page, int? pageSize, PayrollAdministration service, CancellationToken ct) =>
        {
            if (!ValidPaging(page, pageSize)) return Invalid("Tham số phân trang không hợp lệ.");
            return Results.Ok(await service.ListPeriodsAsync(new(page ?? 1, pageSize ?? 20), ct));
        });
        admin.MapGet("/periods/{period}", async (string period, PayrollAdministration service, CancellationToken ct) =>
        {
            var result = await service.GetPeriodAsync(period, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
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
                    : ToProblem(result.Error!);
            });
        writes.MapPut("/bonuses/{id:guid}",
            async (Guid id, UpdateStaffBonus request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.UpdateBonusAsync(id, request, IpAddress(context), ct)));
        writes.MapPost("/bonuses/{id:guid}/approve",
            async (Guid id, PayrollActionReason request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.ApproveBonusAsync(id, request, IpAddress(context), ct)));
        writes.MapPost("/bonuses/{id:guid}/pay",
            async (Guid id, PayrollActionReason request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.PayBonusAsync(id, request, IpAddress(context), ct)));
        writes.MapPost("/bonuses/{id:guid}/void",
            async (Guid id, PayrollActionReason request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.VoidBonusAsync(id, request, IpAddress(context), ct)));
        writes.MapPost("/periods",
            async (GeneratePayrollPeriod request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
            {
                var result = await service.GeneratePeriodAsync(request, IpAddress(context), ct);
                if (!result.IsSuccess) return ToProblem(result.Error!);
                var generation = result.Value!;
                return generation.Created
                    ? Results.Created($"/api/v1/admin/payroll/periods/{generation.View.Period}", generation.View)
                    : Results.Ok(generation.View);
            });
        writes.MapPost("/periods/{period}/lock",
            async (string period, PayrollActionReason request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.LockPeriodAsync(period, request, IpAddress(context), ct)));
        writes.MapPost("/periods/{period}/pay",
            async (string period, PayrollActionReason request, PayrollAdministration service, HttpContext context, CancellationToken ct) =>
                ToResponse(await service.PayPeriodAsync(period, request, IpAddress(context), ct)));

        return endpoints;
    }

    private static bool ValidPaging(int? page, int? pageSize) =>
        page is null or >= 1 && pageSize is null or >= 1 and <= 100 &&
        ((long)(page ?? 1) - 1) * (pageSize ?? 20) <= int.MaxValue;

    private static string? Normalize(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string? IpAddress(HttpContext context) => context.Connection.RemoteIpAddress?.ToString();

    private static IResult Invalid(string detail) =>
        Results.Problem(statusCode: 400, title: "payroll.invalid", detail: detail);

    private static IResult ToResponse(Result result) =>
        result.IsSuccess ? Results.NoContent() : ToProblem(result.Error!);

    private static IResult ToProblem(Error error)
    {
        var status = error.Code switch
        {
            "payroll.not_found" => 404,
            _ => 400
        };
        return Results.Problem(statusCode: status, title: error.Code, detail: error.Message);
    }
}
