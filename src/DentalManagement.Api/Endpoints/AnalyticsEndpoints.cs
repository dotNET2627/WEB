using DentalManagement.Api.Contracts;
using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Analytics.Common;
using DentalManagement.Application.Analytics.GetClinicalAnalytics;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class AnalyticsEndpoints
{
    public static IEndpointRouteBuilder MapAnalyticsEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/analytics")
            .WithTags("Analytics")
            .RequireAuthorization();
        group.RequireClinic();

        group.MapGet("/clinical", async (
            [FromQuery] DateTimeOffset? fromDate,
            [FromQuery] DateTimeOffset? toDate,
            [FromQuery] int? topLimit,
            [FromServices] ICurrentUser currentUser,
            [FromServices] IQueryHandler<GetClinicalAnalyticsQuery, Result<ClinicalAnalyticsDto>> handler,
            CancellationToken cancellationToken) =>
        {
            var query = new GetClinicalAnalyticsQuery(
                currentUser.ClinicId!.Value,
                fromDate,
                toDate,
                topLimit ?? 10);

            var result = await handler.Handle(query, cancellationToken);
            return Results.Ok(new ApiResponse<ClinicalAnalyticsDto>(result.Value!));
        })
        .WithName("GetClinicalAnalytics");

        return endpoints;
    }
}
