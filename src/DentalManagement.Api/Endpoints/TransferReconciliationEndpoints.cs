using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Invoices.VietQr;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using Microsoft.Extensions.Options;

namespace DentalManagement.Api.Endpoints;

public static class TransferReconciliationEndpoints
{
    private const int MaxEventBytes = 16_384;

    public static void MapTransferReconciliationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var staff = endpoints.MapGroup("/api/v1/invoices/bank-transfers").WithTags("VietQR reconciliation");
        staff.RequireClinic();
        staff.RequireAuthorization(DefaultPermissions.Invoices.Read, DefaultPermissions.Invoices.Pay);
        staff.MapGet("", async (int? page, string? status, ICurrentUser user, IBankTransferReceiptRepository receipts,
            TransferReconciliationOptions options, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            if (page is < 1 or > 1_000_000 ||
                status is not (null or BankTransferReceipt.NeedsReview or BankTransferReceipt.Manual or BankTransferReceipt.Applied or BankTransferReceipt.Matched))
                return Results.Problem(statusCode: 400, detail: "Trạng thái hoặc trang không hợp lệ.");
            var clinicId = user.ClinicId!.Value;
            var result = await receipts.ListAsync(clinicId, status, new(page ?? 1, 20), ct);
            return Results.Ok(new { enabled = options.ForClinic(clinicId) is not null, result.Items, result.Page, result.PageSize, result.TotalCount });
        });

        staff.MapPost("/{id}/resolve", async (string id, ResolveBankTransfer request, ICurrentUser user,
            TransferReconciliation reconciliation, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            if (id.Length != 64 || !id.All(Uri.IsHexDigit))
                return Results.Problem(statusCode: 404, detail: "Không tìm thấy giao dịch tại chi nhánh.");
            var result = await reconciliation.ResolveAsync(user.ClinicId!.Value, user.UserId!.Value, id.ToUpperInvariant(), request, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : Problem(result.Error!);
        });

        endpoints.MapPost("/api/v1/integrations/bank-transfers/{channelName}", ReceiveAsync)
            .WithTags("Bank transfer integration")
            .RequireRateLimiting("bank-transfer-event");
    }

    private static async Task<IResult> ReceiveAsync(string channelName, HttpContext context, TransferReconciliationOptions options,
        TransferReconciliation reconciliation, IClock clock, IOptions<Microsoft.AspNetCore.Http.Json.JsonOptions> json,
        CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "private, no-store";
        if (options.Channels.Count == 0)
            return Results.Problem(statusCode: 503, detail: "Tích hợp đối soát chuyển khoản chưa được cấu hình.");
        var request = context.Request;
        var timestamp = request.Headers["X-Transfer-Timestamp"];
        var signature = request.Headers["X-Transfer-Signature"];
        var now = clock.UtcNow.ToUnixTimeSeconds();
        if (!options.Channels.TryGetValue(channelName, out var channel) || channel.GetKey() is not { } key ||
            timestamp.Count != 1 || !long.TryParse(timestamp[0], NumberStyles.None, CultureInfo.InvariantCulture, out var sent) ||
            sent < now - 300 || sent > now + 300 || signature.Count != 1 ||
            signature[0] is not { Length: 64 } signatureHex || !signatureHex.All(Uri.IsHexDigit))
            return InvalidSignature();

        if (!request.HasJsonContentType()) return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
        if (request.ContentLength > MaxEventBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        var buffer = new byte[MaxEventBytes + 1];
        var count = await request.Body.ReadAtLeastAsync(buffer, buffer.Length, false, ct);
        if (count > MaxEventBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);

        using var mac = IncrementalHash.CreateHMAC(HashAlgorithmName.SHA256, key);
        mac.AppendData(Encoding.UTF8.GetBytes($"{channelName}\n{timestamp[0]}\n"));
        mac.AppendData(buffer, 0, count);
        if (!CryptographicOperations.FixedTimeEquals(mac.GetHashAndReset(), Convert.FromHexString(signatureHex)))
            return InvalidSignature();

        BankCredit? credit;
        try
        {
            credit = JsonSerializer.Deserialize<BankCredit>(buffer.AsSpan(0, count), json.Value.SerializerOptions);
        }
        catch (JsonException)
        {
            return Results.Problem(statusCode: 400, detail: "Thông tin giao dịch ghi Có không hợp lệ.");
        }
        if (credit is null) return Results.Problem(statusCode: 400, detail: "Thiếu thông tin giao dịch ghi Có.");

        var result = await reconciliation.ReceiveAsync(channel, credit, ct);
        if (result.IsFailure) return Problem(result.Error!);
        var receipt = result.Value!;
        return Results.Ok(new { receipt.Id, receipt.Status, receipt.ReviewReason });
    }

    private static IResult InvalidSignature() => Results.Problem(statusCode: 401, detail: "Chữ ký chuyển khoản không hợp lệ.");

    private static IResult Problem(Error error) => Results.Problem(title: error.Code, detail: error.Message, statusCode: error.Code switch
    {
        "invoice.not_found" or "transfer.not_found" => 404,
        "transfer.reference_conflict" or "transfer.payment_claimed" => 409,
        _ => 400
    });
}
