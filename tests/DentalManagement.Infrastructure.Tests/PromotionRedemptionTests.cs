using DentalManagement.Domain.Promotions;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Repositories;
using Microsoft.Extensions.Options;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class PromotionRedemptionTests
{
    private sealed class LocalMongoFactAttribute : FactAttribute
    {
        public LocalMongoFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("INVENTORY_TEST_MONGO")))
                Skip = "Set INVENTORY_TEST_MONGO to a local replica set.";
        }
    }

    [LocalMongoFact]
    public async Task Redeem_IsIdempotentPerSource_EnforcesLimit_AndReleaseRestoresUsage()
    {
        MongoSerializationConfiguration.Configure();
        var name = $"dental_promo_test_{Guid.NewGuid():N}";
        var db = new MongoDatabaseContext(Options.Create(new MongoDbOptions
        {
            ConnectionString = Environment.GetEnvironmentVariable("INVENTORY_TEST_MONGO")!,
            DatabaseName = name
        }));
        try
        {
            var repo = new MongoDiscountPromoRepository(db, new MongoSessionAccessor());
            var promo = new DiscountPromo(Guid.NewGuid(), "ONCE", "Một lượt", DiscountType.Percentage, 10m,
                DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1), usageLimit: 1);
            await repo.AddAsync(promo, CancellationToken.None);
            var sourceA = Guid.NewGuid();
            var sourceB = Guid.NewGuid();

            Assert.True(await repo.RedeemAsync(promo, "Invoice", sourceA, 10000m, CancellationToken.None));
            Assert.True(await repo.RedeemAsync(promo, "Invoice", sourceA, 12000m, CancellationToken.None));
            Assert.False(await repo.RedeemAsync(promo, "Invoice", sourceB, 10000m, CancellationToken.None));
            Assert.Equal(1, (await repo.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);

            await repo.ReleaseAsync("Invoice", sourceA, CancellationToken.None);
            Assert.Equal(0, (await repo.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);
            Assert.True(await repo.RedeemAsync(promo, "Invoice", sourceB, 5000m, CancellationToken.None));
            Assert.Equal(1, (await repo.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);
        }
        finally
        {
            await db.Client.DropDatabaseAsync(name);
        }
    }
}
