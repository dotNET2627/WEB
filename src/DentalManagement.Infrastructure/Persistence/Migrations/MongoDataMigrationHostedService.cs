using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Infrastructure.Persistence.Documents;
using Microsoft.Extensions.Hosting;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Migrations;

/// <summary>
/// Chạy migration dữ liệu một lần sau khi index đã được tạo. Đánh dấu bằng collection schemaMigrations.
/// </summary>
public sealed class MongoDataMigrationHostedService(
    MongoDatabaseContext database,
    PortalAccountLinkBackfill portalLinks,
    GlobalPatientBackfill globalPatients,
    IClock clock) : IHostedService
{
    private const string PortalLinksMigration = "2026-12-portal-account-links-v1";
    private const string GlobalPatientMigration = "2026-12-global-patient-v1";
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(2);
    private const int MaxAttempts = 5;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await RunOnceAsync(PortalLinksMigration,
                    () => portalLinks.ApplyAsync(clock.UtcNow, cancellationToken), cancellationToken);
                await RunOnceAsync(GlobalPatientMigration,
                    () => globalPatients.ApplyAsync(cancellationToken), cancellationToken);
                return;
            }
            catch (Exception) when (attempt < MaxAttempts && !cancellationToken.IsCancellationRequested)
            {
                await Task.Delay(RetryDelay, cancellationToken);
            }
        }
    }

    private async Task RunOnceAsync(string id, Func<Task> apply, CancellationToken ct)
    {
        var migrations = database.GetCollection<SchemaMigrationDocument>(
            CollectionNames.SchemaMigrations);

        if (await migrations.Find(document => document.Id == id).AnyAsync(ct)) return;

        await apply();

        try
        {
            await migrations.InsertOneAsync(new SchemaMigrationDocument
            {
                Id = id,
                AppliedAt = clock.UtcNow.UtcDateTime
            }, cancellationToken: ct);
        }
        catch (MongoWriteException exception)
            when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            // Instance khác đã đánh dấu.
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
