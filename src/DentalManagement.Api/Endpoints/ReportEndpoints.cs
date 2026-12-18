using DentalManagement.Api.Extensions;
using DentalManagement.Api.Security;
using DentalManagement.Application.Abstractions.Services;
using Microsoft.AspNetCore.Mvc;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.Reports.GetFinancialReport;
using DentalManagement.Application.Reports;
using DentalManagement.Application.Reports.DoctorRevenue;
using DentalManagement.Application.Reports.FinancialDashboard;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;

namespace DentalManagement.Api.Endpoints;

public static class ReportEndpoints
{
    public static IEndpointRouteBuilder MapReportEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/reports").WithTags("Reports");
        group.RequireClinic();

        // GET /financial — Báo cáo tài chính doanh thu, thực thu, tiền mặt vs chuyển khoản, công nợ
        group.MapGet("/financial", async (
            DateTimeOffset? from,
            DateTimeOffset? to,
            Guid? patientId,
            [FromServices] ICurrentUser user,
            IQueryHandler<GetFinancialReportQuery, Result<FinancialReportDto>> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(new GetFinancialReportQuery(user.ClinicId!.Value, from, to, patientId), ct);
            return result.IsSuccess
                ? Results.Ok(result.Value)
                : Results.Problem(statusCode: 500, detail: result.Error!.Message);
        })
        .WithName("GetFinancialReport")
        .RequireAuthorization(DefaultPermissions.System.ViewReports);

        // GET /financial-dashboard — Bảng điều khiển tài chính (doanh thu, chi phí, dòng tiền ròng, công nợ, biểu đồ)
        group.MapGet("/financial-dashboard", async (
            DateTimeOffset? from,
            DateTimeOffset? to,
            string? preset,
            [FromServices] ICurrentUser user,
            IQueryHandler<GetFinancialDashboardQuery, Result<FinancialDashboardDto>> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(
                new GetFinancialDashboardQuery(user.ClinicId!.Value, from, to, preset ?? "thisMonth"),
                ct);

            if (result.IsSuccess)
                return Results.Ok(result.Value);

            var statusCode = result.Error!.Code == "financial_dashboard.invalid_query" ? 400 : 500;
            return Results.Problem(statusCode: statusCode, detail: result.Error.Message);
        })
        .WithName("GetFinancialDashboard")
        .RequireAuthorization(DefaultPermissions.System.ViewReports);

        // GET /doctor-revenue — Thống kê doanh thu theo y bác sĩ
        group.MapGet("/doctor-revenue", async (
            string? from,
            string? to,
            string? preset,
            Guid? doctorId,
            [FromServices] ICurrentUser user,
            IQueryHandler<GetDoctorRevenueQuery, Result<DoctorRevenueReportDto>> handler,
            CancellationToken ct) =>
        {
            DateOnly? fromDate = null;
            DateOnly? toDate = null;
            DateTimeOffset? fromOffset = null;
            DateTimeOffset? toOffset = null;

            if (!string.IsNullOrWhiteSpace(from))
            {
                if (DateOnly.TryParseExact(from, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var d))
                    fromDate = d;
                else if (DateTimeOffset.TryParse(from, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.RoundtripKind, out var dto))
                    fromOffset = dto;
                else
                    return Results.Problem(statusCode: 400, detail: "Invalid 'from' date format.");
            }

            if (!string.IsNullOrWhiteSpace(to))
            {
                if (DateOnly.TryParseExact(to, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var d))
                    toDate = d;
                else if (DateTimeOffset.TryParse(to, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.RoundtripKind, out var dto))
                    toOffset = dto;
                else
                    return Results.Problem(statusCode: 400, detail: "Invalid 'to' date format.");
            }

            var result = await handler.Handle(
                new GetDoctorRevenueQuery(user.ClinicId!.Value, fromOffset, toOffset, preset ?? "thisMonth", doctorId, fromDate, toDate),
                ct);

            if (result.IsSuccess)
                return Results.Ok(result.Value);

            var statusCode = result.Error!.Code == "doctor_revenue.invalid_query" ? 400 : 500;
            return Results.Problem(statusCode: statusCode, detail: result.Error.Message);
        })
        .WithName("GetDoctorRevenue")
        .RequireAuthorization(DefaultPermissions.System.ViewReports);

        group.MapGet("/dashboard", async (DateOnly from, DateOnly to, string unit,
            ICurrentUser current, IClinicDashboard dashboard, HttpContext context, CancellationToken ct) =>
        {
            var period = new DashboardPeriod(from, to, unit);
            if (!period.IsValid)
                return Results.Problem(statusCode: 400, detail: "Khoảng thời gian không hợp lệ.");
            if (period.Buckets().Take(367).Count() > 366)
                return Results.Problem(statusCode: 400, detail: "Tối đa 366 mốc. Hãy chọn khoảng ngắn hơn hoặc đơn vị lớn hơn.");

            context.Response.Headers.CacheControl = "private, no-store";
            return Results.Ok(await dashboard.GetAsync(current.ClinicId!.Value, period, ct));
        }).RequireAuthorization(DefaultPermissions.System.ViewReports);

        group.MapGet("/overview", async (DateOnly? date, ICurrentUser current, OperationsOverview service, CancellationToken ct) =>
            ToOverview(await service.GetAsync(current.ClinicId!.Value, date, ct)))
            .RequireAuthorization(DefaultPermissions.System.ViewReports);

        endpoints.MapGet("/api/v1/admin/dashboard/summary",
            async (DateOnly? date, Guid? clinicId, OperationsOverview service, CancellationToken ct) =>
                ToOverview(await service.GetAsync(clinicId, date, ct)))
            .WithTags("Reports")
            .RequireAuthorization(PermissionAuthorizationHandler.SuperAdminPolicy, DefaultPermissions.System.ViewReports);

        endpoints.MapGet("/api/v1/admin/dashboard/overview",
            async (DateOnly? from, DateOnly? to, Guid? clinicId, AdminOverview service, HttpContext context, CancellationToken ct) =>
            {
                context.Response.Headers.CacheControl = "private, no-store";
                var result = await service.GetAsync(clinicId, from, to, ct);
                if (result.IsSuccess)
                    return Results.Ok(result.Value);
                var statusCode = result.Error!.Code == "clinic.not_found" ? 404 : 400;
                return Results.Problem(statusCode: statusCode, detail: result.Error.Message);
            })
            .WithTags("Reports")
            .RequireAuthorization(PermissionAuthorizationHandler.SuperAdminPolicy, DefaultPermissions.System.ViewReports);

        return endpoints;
    }

    private static IResult ToOverview(Result<OperationsOverviewResult> result) =>
        result.IsSuccess ? Results.Ok(result.Value) : Results.Problem(
            statusCode: result.Error!.Code == "clinic.not_found" ? 404 : 400, detail: result.Error.Message);
}
