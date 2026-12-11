using DentalManagement.Application.Analytics.Common;

namespace DentalManagement.Application.Abstractions.Services;

public interface IClinicalAnalyticsService
{
    Task<ClinicalAnalyticsDto> GetClinicalAnalyticsAsync(
        Guid clinicId,
        DateTimeOffset? fromDate,
        DateTimeOffset? toDate,
        int topProceduresLimit,
        CancellationToken cancellationToken);
}
