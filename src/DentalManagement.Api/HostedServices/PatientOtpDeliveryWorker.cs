using DentalManagement.Api.Services;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.PatientPortal;

namespace DentalManagement.Api.HostedServices;

public sealed class PatientOtpDeliveryWorker(IServiceScopeFactory scopes, ILogger<PatientOtpDeliveryWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (await DeliverNextAsync(stoppingToken)) continue;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception)
            {
                logger.LogWarning("Could not process a patient OTP delivery.");
            }

            await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);
        }
    }

    private async Task<bool> DeliverNextAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var repository = services.GetRequiredService<IPatientOtpRepository>();
        var clock = services.GetRequiredService<IClock>();
        var challenge = await repository.LeaseDeliveryAsync(clock.UtcNow, ct);
        if (challenge is null) return false;
        var sms = await services.GetRequiredService<PatientOtp>().PrepareDeliveryAsync(challenge, ct);
        if (sms is null || await services.GetRequiredService<PatientOtpRelay>().DeliverAsync(sms, ct))
            await repository.CompleteDeliveryAsync(challenge, ct);
        return true;
    }
}
