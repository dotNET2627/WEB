namespace DentalManagement.Application.PatientPortal;

public interface IPortalEmailSender
{
    bool Configured { get; }
    Task<bool> SendAsync(string recipient, string code, CancellationToken ct);
}
