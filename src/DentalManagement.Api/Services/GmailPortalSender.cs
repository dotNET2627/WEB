using System.Net;
using System.Net.Mail;
using System.Text;
using DentalManagement.Application.PatientPortal;

namespace DentalManagement.Api.Services;

internal sealed class GmailPortalSender(IConfiguration config, ILogger<GmailPortalSender> logger) : IPortalEmailSender
{
    private readonly string? _address = config["PortalGmail:Address"]?.Trim();
    private readonly string? _password = config["PortalGmail:AppPassword"]?.Replace(" ", "");

    public bool Configured => MailAddress.TryCreate(_address, out _) && !string.IsNullOrWhiteSpace(_password);

    public async Task<bool> SendAsync(string recipient, string code, CancellationToken ct)
    {
        if (!Configured) return false;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(8));
        try
        {
            using var message = new MailMessage(new MailAddress(_address!, "Dental Care"), new MailAddress(recipient))
            {
                Subject = "Mã xác minh sổ khám Dental Care",
                SubjectEncoding = Encoding.UTF8,
                BodyEncoding = Encoding.UTF8,
                Body = $"Mã xác minh của bạn là\n\n{code}\n\n" +
                    "Mã dùng một lần trong 15 phút. Hãy nhập mã tại cổng bệnh nhân Dental Care. " +
                    "Không chia sẻ mã với người khác. Nếu bạn không yêu cầu mã, hãy bỏ qua thư này."
            };
            using var smtp = new SmtpClient("smtp.gmail.com", 587)
            {
                EnableSsl = true, Credentials = new NetworkCredential(_address, _password)
            };
            await smtp.SendMailAsync(message, timeout.Token);
            return true;
        }
        catch (Exception ex) when (ex is SmtpException or FormatException or InvalidOperationException or OperationCanceledException)
        {
            logger.LogWarning("Portal email delivery failed ({Kind})", ex.GetType().Name);
            return false;
        }
    }
}
