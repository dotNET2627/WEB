using DentalManagement.Application.Abstractions.Services;

namespace DentalManagement.Application.Tests.Fakes;

internal sealed class StubClock(DateTimeOffset now) : IClock
{
    public DateTimeOffset UtcNow { get; } = now;
}

internal sealed class StubPatientCodeGenerator : IPatientCodeGenerator
{
    private int _next;

    public Task<string> NextAsync(CancellationToken cancellationToken) =>
        Task.FromResult($"BN-{++_next:D6}");
}
