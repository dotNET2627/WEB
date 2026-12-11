using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Analytics.Common;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Analytics.GetClinicalAnalytics;

public sealed class GetClinicalAnalyticsHandler(
    IClinicalAnalyticsService analyticsService) : IQueryHandler<GetClinicalAnalyticsQuery, Result<ClinicalAnalyticsDto>>
{
    public async Task<Result<ClinicalAnalyticsDto>> Handle(GetClinicalAnalyticsQuery query, CancellationToken cancellationToken)
    {
        var limit = Math.Clamp(query.TopLimit, 1, 50);
        var result = await analyticsService.GetClinicalAnalyticsAsync(
            query.ClinicId,
            query.FromDate,
            query.ToDate,
            limit,
            cancellationToken);

        return Result<ClinicalAnalyticsDto>.Success(result);
    }
}
