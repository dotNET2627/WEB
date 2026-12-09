namespace DentalManagement.Application.Abstractions.Services;

public interface IPatientCodeGenerator
{
    Task<string> NextAsync(CancellationToken cancellationToken);
}
