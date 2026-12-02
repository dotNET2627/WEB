using DentalManagement.Infrastructure.Persistence;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DentalManagement.Api.Services;

internal sealed class MongoReadinessCheck(MongoDatabaseContext database) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context, CancellationToken cancellationToken) =>
        await database.HasWritableReplicaSetAsync(cancellationToken)
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Unhealthy("MongoDB cần primary của replica set.");
}

internal sealed class RedisReadinessCheck(IDistributedCache cache) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context, CancellationToken cancellationToken)
    {
        await cache.GetAsync("__health:readiness", cancellationToken).WaitAsync(cancellationToken);
        return HealthCheckResult.Healthy();
    }
}
