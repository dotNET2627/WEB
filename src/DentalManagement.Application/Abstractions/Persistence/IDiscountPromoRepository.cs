using DentalManagement.Application.Common;
using DentalManagement.Domain.Promotions;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IDiscountPromoRepository
{
    Task<DiscountPromo?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<DiscountPromo?> GetByCodeAsync(string code, CancellationToken cancellationToken);
    Task<bool> PromoCodeExistsAsync(string code, Guid? excludingId, CancellationToken cancellationToken);
    Task<PagedResult<DiscountPromo>> SearchAsync(
        string? searchTerm,
        DiscountType? discountType,
        bool? isActive,
        PagedQuery pagedQuery,
        CancellationToken cancellationToken);
    Task AddAsync(DiscountPromo promo, CancellationToken cancellationToken);
    Task ReplaceAsync(DiscountPromo promo, CancellationToken cancellationToken);
    Task<bool> RedeemAsync(DiscountPromo promo, string sourceType, Guid sourceId, decimal discountAmount,
        CancellationToken cancellationToken, Guid? patientId = null);
    Task ReleaseAsync(string sourceType, Guid sourceId, CancellationToken cancellationToken);
    Task<bool> HasRedemptionAsync(Guid promoId, string sourceType, Guid sourceId, CancellationToken cancellationToken);
    Task<int> GetPatientUsageCountAsync(Guid promoId, Guid patientId, CancellationToken cancellationToken);
    Task<IReadOnlyList<DiscountPromo>> GetAvailableAsync(DateTimeOffset now, CancellationToken cancellationToken);
    Task DeleteAsync(Guid id, CancellationToken cancellationToken);
}
