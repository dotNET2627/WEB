using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Infrastructure.Persistence.Documents;
using Microsoft.Extensions.Hosting;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Migrations;

/// <summary>
/// Chạy migration dữ liệu một lần sau khi index đã được tạo. Đánh dấu bằng collection schemaMigrations.
/// </summary>
public sealed class MongoDataMigrationHostedService(
    MongoDatabaseContext database, PortalAccountLinkBackfill portalLinks, IClock clock) : IHostedService
{
    private const string MigrationId = "2026-12-portal-account-links-v1";
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(2);
    private const int MaxAttempts = 5;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                var migrations = database.GetCollection<SchemaMigrationDocument>(CollectionNames.SchemaMigrations);
                if (await migrations.Find(doc => doc.Id == MigrationId).AnyAsync(cancellationToken))
                    return;

                await portalLinks.ApplyAsync(clock.UtcNow, cancellationToken);
                try
                {
                    await migrations.InsertOneAsync(new SchemaMigrationDocument
                    {
                        Id = MigrationId,
                        AppliedAt = clock.UtcNow.UtcDateTime
                    }, cancellationToken: cancellationToken);
                }
                catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
                {
                    // Một instance khác đã đánh dấu migration.
                }
                return;
            }
            catch (Exception) when (attempt < MaxAttempts && !cancellationToken.IsCancellationRequested)
            {
                await Task.Delay(RetryDelay, cancellationToken);
            }
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
