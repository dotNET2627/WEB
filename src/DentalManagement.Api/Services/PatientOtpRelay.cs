using System.Net.Http.Headers;
using System.Net.Http.Json;
using DentalManagement.Application.PatientPortal;

namespace DentalManagement.Api.Services;

public sealed class PatientOtpRelay(HttpClient http, PatientOtpOptions options)
{
    public async Task<bool> DeliverAsync(OtpDelivery delivery, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, options.RelayAddress);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.RelayToken);
        request.Headers.Add("Idempotency-Key", delivery.RequestId);
        request.Content = JsonContent.Create(delivery);
        using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        return response.IsSuccessStatusCode;
    }
}
