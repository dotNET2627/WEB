using DentalManagement.Application.Analytics.Common;
using DentalManagement.Application.Common;

namespace DentalManagement.Application.Analytics.GetClinicalAnalytics;

public sealed record GetClinicalAnalyticsQuery(
    Guid ClinicId,
    DateTimeOffset? FromDate,
    DateTimeOffset? ToDate,
    int TopLimit = 10) : IQuery<Result<ClinicalAnalyticsDto>>;
