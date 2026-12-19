using System.Text.RegularExpressions;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Promotions;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoDiscountPromoRepository : IDiscountPromoRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoDiscountPromoRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<DiscountPromo?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var document = await _context.DiscountPromos
            .Find(x => x.Id == id)
            .FirstOrDefaultAsync(cancellationToken);

        return document is null ? null : DiscountPromoDocumentMapper.ToDomain(document);
    }

    public async Task<DiscountPromo?> GetByCodeAsync(string code, CancellationToken cancellationToken)
    {
        var normalized = code.Trim().ToUpperInvariant();
        var filter = Builders<DiscountPromoDocument>.Filter.Eq(x => x.Code, normalized);
        var document = _sessionAccessor.Current is { } session
            ? await _context.DiscountPromos.Find(session, filter).FirstOrDefaultAsync(cancellationToken)
            : await _context.DiscountPromos.Find(filter).FirstOrDefaultAsync(cancellationToken);

        return document is null ? null : DiscountPromoDocumentMapper.ToDomain(document);
    }

    public Task<bool> PromoCodeExistsAsync(string code, Guid? excludingId, CancellationToken cancellationToken)
    {
        var normalized = code.Trim().ToUpperInvariant();
        var filterBuilder = Builders<DiscountPromoDocument>.Filter;
        var filter = filterBuilder.Eq(x => x.Code, normalized);

        if (excludingId.HasValue)
        {
            filter &= filterBuilder.Ne(x => x.Id, excludingId.Value);
        }

        return _context.DiscountPromos.Find(filter).AnyAsync(cancellationToken);
    }

    public async Task<PagedResult<DiscountPromo>> SearchAsync(
        string? searchTerm,
        DiscountType? discountType,
        bool? isActive,
        PagedQuery pagedQuery,
        CancellationToken cancellationToken)
    {
        var filterBuilder = Builders<DiscountPromoDocument>.Filter;
        var filter = filterBuilder.Empty;

        if (!string.IsNullOrWhiteSpace(searchTerm))
        {
            var pattern = Regex.Escape(searchTerm.Trim());
            var regex = new BsonRegularExpression(pattern, "i");
            filter &= filterBuilder.Or(
                filterBuilder.Regex(x => x.Code, regex),
                filterBuilder.Regex(x => x.Title, regex));
        }

        if (discountType.HasValue)
        {
            filter &= filterBuilder.Eq(x => x.DiscountType, (int)discountType.Value);
        }

        if (isActive.HasValue)
        {
            filter &= filterBuilder.Eq(x => x.IsActive, isActive.Value);
        }

        var totalCount = await _context.DiscountPromos.CountDocumentsAsync(filter, cancellationToken: cancellationToken);

        var skip = (pagedQuery.Page - 1) * pagedQuery.PageSize;
        var documents = await _context.DiscountPromos
            .Find(filter)
            .SortByDescending(x => x.CreatedAt)
            .Skip(skip)
            .Limit(pagedQuery.PageSize)
            .ToListAsync(cancellationToken);

        var items = documents.Select(DiscountPromoDocumentMapper.ToDomain).ToList();

        return new PagedResult<DiscountPromo>(items, pagedQuery.Page, pagedQuery.PageSize, totalCount);
    }

    public async Task AddAsync(DiscountPromo promo, CancellationToken cancellationToken)
    {
        var document = DiscountPromoDocumentMapper.ToDocument(promo);

        if (_sessionAccessor.Current is { } session)
        {
            await _context.DiscountPromos.InsertOneAsync(session, document, cancellationToken: cancellationToken);
            return;
        }

        await _context.DiscountPromos.InsertOneAsync(document, cancellationToken: cancellationToken);
    }

    public async Task ReplaceAsync(DiscountPromo promo, CancellationToken cancellationToken)
    {
        var document = DiscountPromoDocumentMapper.ToDocument(promo);
        var update = Builders<DiscountPromoDocument>.Update
            .Set(x => x.Title, document.Title)
            .Set(x => x.Description, document.Description)
            .Set(x => x.DiscountType, document.DiscountType)
            .Set(x => x.DiscountValue, document.DiscountValue)
            .Set(x => x.MaxDiscountAmount, document.MaxDiscountAmount)
            .Set(x => x.MinOrderAmount, document.MinOrderAmount)
            .Set(x => x.StartDate, document.StartDate)
            .Set(x => x.EndDate, document.EndDate)
            .Set(x => x.UsageLimit, document.UsageLimit)
            .Set(x => x.PerPatientUsageLimit, document.PerPatientUsageLimit)
            .Set(x => x.Scope, document.Scope)
            .Set(x => x.ApplicableServiceIds, document.ApplicableServiceIds)
            .Set(x => x.ApplicableCategoryIds, document.ApplicableCategoryIds)
            .Set(x => x.IsActive, document.IsActive)
            .Set(x => x.UpdatedAt, document.UpdatedAt);

        if (_sessionAccessor.Current is { } session)
        {
            await _context.DiscountPromos.UpdateOneAsync(
                session,
                x => x.Id == document.Id,
                update,
                cancellationToken: cancellationToken);
            return;
        }

        await _context.DiscountPromos.UpdateOneAsync(
            x => x.Id == document.Id,
            update,
            cancellationToken: cancellationToken);
    }

    public async Task<bool> RedeemAsync(DiscountPromo promo, string sourceType, Guid sourceId, decimal discountAmount,
        CancellationToken cancellationToken, Guid? patientId = null)
    {
        var session = _sessionAccessor.Current;
        var now = DateTimeOffset.UtcNow;
        var redemptions = _context.PromotionRedemptions;
        var redemptionFilter = Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.SourceType, sourceType)
            & Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.SourceId, sourceId);
        var existing = session is null
            ? await redemptions.Find(redemptionFilter).FirstOrDefaultAsync(cancellationToken)
            : await redemptions.Find(session, redemptionFilter).FirstOrDefaultAsync(cancellationToken);

        if (existing is not null && existing.PromoId == promo.Id)
        {
            if (existing.DiscountAmount != discountAmount || existing.PatientId != patientId)
            {
                var refresh = Builders<PromotionRedemptionDocument>.Update
                    .Set(x => x.DiscountAmount, discountAmount)
                    .Set(x => x.PatientId, patientId ?? existing.PatientId)
                    .Set(x => x.UpdatedAt, now);
                if (session is null)
                    await redemptions.UpdateOneAsync(x => x.Id == existing.Id, refresh, cancellationToken: cancellationToken);
                else
                    await redemptions.UpdateOneAsync(session, x => x.Id == existing.Id, refresh, cancellationToken: cancellationToken);
            }
            return true;
        }

        var promoFilter = Builders<DiscountPromoDocument>.Filter.Eq(x => x.Id, promo.Id);
        if (promo.UsageLimit.HasValue)
            promoFilter &= Builders<DiscountPromoDocument>.Filter.Lt(x => x.UsedCount, promo.UsageLimit.Value);
        var usageUpdate = Builders<DiscountPromoDocument>.Update.Inc(x => x.UsedCount, 1).Set(x => x.UpdatedAt, now);
        var usage = session is null
            ? await _context.DiscountPromos.UpdateOneAsync(promoFilter, usageUpdate, cancellationToken: cancellationToken)
            : await _context.DiscountPromos.UpdateOneAsync(session, promoFilter, usageUpdate, cancellationToken: cancellationToken);
        if (usage.ModifiedCount == 0) return false;

        if (existing is not null)
        {
            var oldFilter = Builders<DiscountPromoDocument>.Filter.Eq(x => x.Id, existing.PromoId)
                & Builders<DiscountPromoDocument>.Filter.Gt(x => x.UsedCount, 0);
            var releaseUpdate = Builders<DiscountPromoDocument>.Update.Inc(x => x.UsedCount, -1).Set(x => x.UpdatedAt, now);
            if (session is null)
                await _context.DiscountPromos.UpdateOneAsync(oldFilter, releaseUpdate, cancellationToken: cancellationToken);
            else
                await _context.DiscountPromos.UpdateOneAsync(session, oldFilter, releaseUpdate, cancellationToken: cancellationToken);
            var replace = Builders<PromotionRedemptionDocument>.Update
                .Set(x => x.PromoId, promo.Id)
                .Set(x => x.DiscountAmount, discountAmount)
                .Set(x => x.PatientId, patientId ?? existing.PatientId)
                .Set(x => x.UpdatedAt, now);
            if (session is null)
                await redemptions.UpdateOneAsync(x => x.Id == existing.Id, replace, cancellationToken: cancellationToken);
            else
                await redemptions.UpdateOneAsync(session, x => x.Id == existing.Id, replace, cancellationToken: cancellationToken);
            return true;
        }

        var redemption = new PromotionRedemptionDocument
        {
            Id = Guid.NewGuid(),
            PromoId = promo.Id,
            SourceType = sourceType,
            SourceId = sourceId,
            PatientId = patientId,
            DiscountAmount = discountAmount,
            CreatedAt = now,
            UpdatedAt = now
        };
        if (session is null)
            await redemptions.InsertOneAsync(redemption, cancellationToken: cancellationToken);
        else
            await redemptions.InsertOneAsync(session, redemption, cancellationToken: cancellationToken);
        return true;
    }

    public async Task<bool> HasRedemptionAsync(Guid promoId, string sourceType, Guid sourceId,
        CancellationToken cancellationToken)
    {
        var session = _sessionAccessor.Current;
        var filter = Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.PromoId, promoId)
            & Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.SourceType, sourceType)
            & Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.SourceId, sourceId);
        return session is null
            ? await _context.PromotionRedemptions.Find(filter).AnyAsync(cancellationToken)
            : await _context.PromotionRedemptions.Find(session, filter).AnyAsync(cancellationToken);
    }

    public async Task ReleaseAsync(string sourceType, Guid sourceId, CancellationToken cancellationToken)
    {
        var session = _sessionAccessor.Current;
        var redemptions = _context.PromotionRedemptions;
        var filter = Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.SourceType, sourceType)
            & Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.SourceId, sourceId);
        var existing = session is null
            ? await redemptions.Find(filter).FirstOrDefaultAsync(cancellationToken)
            : await redemptions.Find(session, filter).FirstOrDefaultAsync(cancellationToken);
        if (existing is null) return;

        var now = DateTimeOffset.UtcNow;
        var promoFilter = Builders<DiscountPromoDocument>.Filter.Eq(x => x.Id, existing.PromoId)
            & Builders<DiscountPromoDocument>.Filter.Gt(x => x.UsedCount, 0);
        var release = Builders<DiscountPromoDocument>.Update.Inc(x => x.UsedCount, -1).Set(x => x.UpdatedAt, now);
        if (session is null)
            await _context.DiscountPromos.UpdateOneAsync(promoFilter, release, cancellationToken: cancellationToken);
        else
            await _context.DiscountPromos.UpdateOneAsync(session, promoFilter, release, cancellationToken: cancellationToken);
        if (session is null)
            await redemptions.DeleteOneAsync(x => x.Id == existing.Id, cancellationToken: cancellationToken);
        else
            await redemptions.DeleteOneAsync(session, x => x.Id == existing.Id, cancellationToken: cancellationToken);
    }

    public async Task<int> GetPatientUsageCountAsync(Guid promoId, Guid patientId, CancellationToken cancellationToken)
    {
        var session = _sessionAccessor.Current;
        var filter = Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.PromoId, promoId)
            & Builders<PromotionRedemptionDocument>.Filter.Eq(x => x.PatientId, patientId);
        var count = session is null
            ? await _context.PromotionRedemptions.CountDocumentsAsync(filter, cancellationToken: cancellationToken)
            : await _context.PromotionRedemptions.CountDocumentsAsync(session, filter, cancellationToken: cancellationToken);
        return (int)count;
    }

    public async Task<IReadOnlyList<DiscountPromo>> GetAvailableAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        var filterBuilder = Builders<DiscountPromoDocument>.Filter;
        var filter = filterBuilder.Eq(x => x.IsActive, true)
            & filterBuilder.Lte(x => x.StartDate, now)
            & filterBuilder.Or(
                filterBuilder.Eq(x => x.EndDate, null),
                filterBuilder.Gte(x => x.EndDate, now));

        var session = _sessionAccessor.Current;
        var documents = session is null
            ? await _context.DiscountPromos.Find(filter).SortByDescending(x => x.CreatedAt).ToListAsync(cancellationToken)
            : await _context.DiscountPromos.Find(session, filter).SortByDescending(x => x.CreatedAt).ToListAsync(cancellationToken);

        return documents.Select(DiscountPromoDocumentMapper.ToDomain).ToList();
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        if (_sessionAccessor.Current is { } session)
        {
            await _context.DiscountPromos.DeleteOneAsync(
                session,
                x => x.Id == id,
                cancellationToken: cancellationToken);
            return;
        }

        await _context.DiscountPromos.DeleteOneAsync(x => x.Id == id, cancellationToken: cancellationToken);
    }
}
