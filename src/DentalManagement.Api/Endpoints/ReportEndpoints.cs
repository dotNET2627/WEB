using DentalManagement.Api.Extensions;
using DentalManagement.Api.Security;
using DentalManagement.Application.Abstractions.Services;
using Microsoft.AspNetCore.Mvc;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.Reports.GetFinancialReport;
using DentalManagement.Application.Reports;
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

        group.MapGet("/overview", async (DateOnly? date, ICurrentUser current, OperationsOverview service, CancellationToken ct) =>
            ToOverview(await service.GetAsync(current.ClinicId!.Value, date, ct)))
            .RequireAuthorization(DefaultPermissions.System.ViewReports);

        endpoints.MapGet("/api/v1/admin/dashboard/summary",
            async (DateOnly? date, Guid? clinicId, OperationsOverview service, CancellationToken ct) =>
                ToOverview(await service.GetAsync(clinicId, date, ct)))
            .WithTags("Reports")
            .RequireAuthorization(PermissionAuthorizationHandler.SuperAdminPolicy, DefaultPermissions.System.ViewReports);

        return endpoints;
    }

    private static IResult ToOverview(Result<OperationsOverviewResult> result) =>
        result.IsSuccess ? Results.Ok(result.Value) : Results.Problem(
            statusCode: result.Error!.Code == "clinic.not_found" ? 404 : 400, detail: result.Error.Message);
}
