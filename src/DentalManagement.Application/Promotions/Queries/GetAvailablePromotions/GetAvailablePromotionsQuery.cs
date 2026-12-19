using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Promotions.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Promotions.Queries.GetAvailablePromotions;

public sealed record GetAvailablePromotionsQuery(
    Guid PatientId,
    decimal OrderAmount = 0m,
    IReadOnlyCollection<Guid>? ServiceIds = null,
    IReadOnlyCollection<Guid>? CategoryIds = null,
    string? SourceType = null,
    Guid? SourceId = null);

public sealed class GetAvailablePromotionsQueryHandler
    : IQueryHandler<GetAvailablePromotionsQuery, Result<IReadOnlyList<AvailablePromoDto>>>
{
    private readonly IDiscountPromoRepository _promoRepository;
    private readonly IClock _clock;

    public GetAvailablePromotionsQueryHandler(IDiscountPromoRepository promoRepository, IClock clock)
    {
        _promoRepository = promoRepository;
        _clock = clock;
    }

    public async Task<Result<IReadOnlyList<AvailablePromoDto>>> Handle(
        GetAvailablePromotionsQuery query,
        CancellationToken cancellationToken)
    {
        var now = _clock.UtcNow;
        var promos = await _promoRepository.GetAvailableAsync(now, cancellationToken);
        var items = new List<AvailablePromoDto>(promos.Count);

        foreach (var promo in promos)
        {
            var alreadyRedeemed = query.SourceType is not null && query.SourceId is { } sourceId &&
                await _promoRepository.HasRedemptionAsync(promo.Id, query.SourceType, sourceId, cancellationToken);

            int? patientUsedCount = null;
            int? patientRemaining = null;
            if (promo.PerPatientUsageLimit.HasValue && query.PatientId != Guid.Empty)
            {
                patientUsedCount = await _promoRepository.GetPatientUsageCountAsync(promo.Id, query.PatientId, cancellationToken);
                patientRemaining = Math.Max(0, promo.PerPatientUsageLimit.Value - patientUsedCount.Value);
            }

            int? remainingUsage = promo.UsageLimit.HasValue
                ? Math.Max(0, promo.UsageLimit.Value - promo.UsedCount)
                : null;

            var canApply = promo.CanApply(
                query.OrderAmount,
                query.ServiceIds,
                query.CategoryIds,
                now,
                alreadyRedeemed,
                patientUsedCount);

            var estimatedDiscount = canApply.IsSuccess && query.OrderAmount > 0
                ? promo.CalculateDiscount(query.OrderAmount)
                : 0m;

            items.Add(new AvailablePromoDto(
                Promo: PromotionDtoMapper.ToDto(promo),
                IsEligible: canApply.IsSuccess,
                IneligibleReason: canApply.IsFailure ? canApply.Error?.Message : null,
                EstimatedDiscountAmount: estimatedDiscount,
                RemainingUsage: remainingUsage,
                PatientRemainingUsage: patientRemaining));
        }

        var sorted = items
            .OrderByDescending(x => x.IsEligible)
            .ThenByDescending(x => x.EstimatedDiscountAmount)
            .ThenBy(x => x.Promo.EndDate ?? DateTimeOffset.MaxValue)
            .ToList();

        return Result<IReadOnlyList<AvailablePromoDto>>.Success(sorted);
    }
}
