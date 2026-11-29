using DentalManagement.Application.PatientPortal;
using DentalManagement.Domain.Common;

namespace DentalManagement.Api.Endpoints;

internal static class PatientOtpEndpoints
{
    public static void MapPatientOtp(this RouteGroupBuilder portal)
    {
        var otp = portal.MapGroup("/auth/otp").WithTags("Patient SMS OTP");
        otp.AddEndpointFilter(async (invocation, next) =>
        {
            invocation.HttpContext.Response.Headers.CacheControl = "private, no-store";
            return await next(invocation);
        });
        otp.MapGet("/config", (PatientOtpOptions options) => Results.Ok(new { options.Enabled }));

        otp.MapPost("/login/request", async (OtpPhone request, PatientOtpOptions options, PatientOtp service,
            HttpContext context, CancellationToken ct) =>
            options.Enabled ? RequestResult(await service.RequestLoginAsync(request.PhoneNumber, ct), context) : Disabled())
            .RequireRateLimiting("portal-otp");

        otp.MapPost("/link/request", async (PatientOtpOptions options, PatientOtp service, HttpContext context, CancellationToken ct) =>
            options.Enabled
                ? RequestResult(await service.RequestLinkAsync(PatientPortalEndpoints.SessionToken(context), ct), context)
                : Disabled()).RequireRateLimiting("portal-otp");

        otp.MapPost("/login/verify", async (OtpProof proof, PatientOtpOptions options, PatientOtp service, CancellationToken ct) =>
        {
            if (!options.Enabled) return Disabled();
            var result = await service.VerifyAsync(proof.Challenge, proof.Otp, null, linking: false, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : Failure(result.Error!);
        }).RequireRateLimiting("portal-otp");

        otp.MapPost("/link/verify", async (OtpProof proof, PatientOtpOptions options, PatientOtp service,
            HttpContext context, CancellationToken ct) =>
        {
            if (!options.Enabled) return Disabled();
            var result = await service.VerifyAsync(proof.Challenge, proof.Otp, PatientPortalEndpoints.SessionToken(context), linking: true, ct);
            return result.IsSuccess ? Results.NoContent() : Failure(result.Error!);
        }).RequireRateLimiting("portal-otp");
    }

    private static IResult RequestResult(Result<OtpRequestOutcome> result, HttpContext context)
    {
        if (result.IsFailure) return Failure(result.Error!);
        var requested = result.Value!;
        if (requested.Challenge is null)
        {
            context.Response.Headers.RetryAfter = requested.RetryAfterSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Results.Json(new { error = "Vui lòng chờ trước khi yêu cầu mã mới.", cooldownSeconds = requested.RetryAfterSeconds },
                statusCode: StatusCodes.Status429TooManyRequests);
        }

        return Results.Ok(new
        {
            requested.Challenge,
            phoneMasked = requested.MaskedPhone,
            cooldownSeconds = requested.RetryAfterSeconds,
            message = "Nếu số điện thoại đủ điều kiện, mã xác thực sẽ được gửi qua SMS."
        });
    }

    private static IResult Disabled() =>
        Results.Problem(statusCode: 503, detail: "Đăng nhập bằng OTP hiện chưa mở. Bạn có thể dùng mã phòng khám cấp.");
    private static IResult Failure(Error error) => Results.Problem(detail: error.Message, statusCode: error.Code switch
    {
        "otp.invalid" => 401,
        "otp.link_unavailable" or "otp.link_conflict" => 409,
        _ => 400
    });

    public sealed record OtpPhone(string? PhoneNumber);
    public sealed record OtpProof(string? Challenge, string? Otp);
}
