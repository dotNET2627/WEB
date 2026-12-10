using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Analytics.Common;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mongo;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Services.Analytics;

public sealed class MongoClinicalAnalyticsService(MongoDbContext context) : IClinicalAnalyticsService
{
    private readonly IMongoCollection<TreatmentPlanDocument> _plans =
        context.GetCollection<TreatmentPlanDocument>("treatment_plans");

    private readonly IMongoCollection<TreatmentStepDocument> _steps =
        context.GetCollection<TreatmentStepDocument>("treatment_steps");

    public async Task<ClinicalAnalyticsDto> GetClinicalAnalyticsAsync(
        Guid clinicId,
        DateTimeOffset? fromDate,
        DateTimeOffset? toDate,
        int topProceduresLimit,
        CancellationToken cancellationToken)
    {
        var planBuilder = Builders<TreatmentPlanDocument>.Filter;
        var planFilter = planBuilder.Eq(x => x.ClinicId, clinicId);
        if (fromDate.HasValue)
        {
            planFilter &= planBuilder.Gte(x => x.CreatedAt, fromDate.Value);
        }
        if (toDate.HasValue)
        {
            planFilter &= planBuilder.Lte(x => x.CreatedAt, toDate.Value);
        }

        var plans = await _plans.Find(planFilter).ToListAsync(cancellationToken);

        var totalPlans = plans.Count;
        var completed = plans.Count(p => p.Status == TreatmentPlanStatus.Completed.ToString());
        var inProgress = plans.Count(p => p.Status == TreatmentPlanStatus.InProgress.ToString());
        var paused = plans.Count(p => p.Status == TreatmentPlanStatus.Paused.ToString());
        var cancelled = plans.Count(p => p.Status == TreatmentPlanStatus.Cancelled.ToString());
        var completionRate = totalPlans > 0
            ? Math.Round((double)completed / totalPlans * 100, 1)
            : 0;

        var stepBuilder = Builders<TreatmentStepDocument>.Filter;
        var stepFilter = stepBuilder.Eq(x => x.ClinicId, clinicId);
        if (fromDate.HasValue)
        {
            stepFilter &= stepBuilder.Gte(x => x.CreatedAt, fromDate.Value);
        }
        if (toDate.HasValue)
        {
            stepFilter &= stepBuilder.Lte(x => x.CreatedAt, toDate.Value);
        }

        var steps = await _steps.Find(stepFilter).ToListAsync(cancellationToken);

        var topProcedures = steps
            .Where(s => !string.IsNullOrWhiteSpace(s.Title))
            .GroupBy(s => s.Title.Trim(), StringComparer.OrdinalIgnoreCase)
            .Select(g => new TopProcedureStatDto(
                g.First().Title.Trim(),
                g.Count(),
                g.Sum(x => x.EstimatedCost)))
            .OrderByDescending(x => x.Count)
            .ThenByDescending(x => x.TotalEstimatedRevenue)
            .Take(topProceduresLimit)
            .ToList();

        return new ClinicalAnalyticsDto(
            totalPlans,
            completed,
            inProgress,
            paused,
            cancelled,
            completionRate,
            steps.Count,
            topProcedures);
    }
}
