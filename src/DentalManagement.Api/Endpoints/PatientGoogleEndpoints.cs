using System.Security.Claims;
using DentalManagement.Api.Security;
using DentalManagement.Application.PatientPortal;
using Microsoft.AspNetCore.Authentication;

namespace DentalManagement.Api.Endpoints;

internal static class PatientGoogleEndpoints
{
    public static void MapPatientGoogle(this RouteGroupBuilder portal)
    {
        var google = portal.MapGroup("/auth/google").WithTags("Patient Google sign-in");
        google.AddEndpointFilter(async (invocation, next) =>
        {
            invocation.HttpContext.Response.Headers.CacheControl = "private, no-store";
            return await next(invocation);
        });

        google.MapGet("/config", (PatientGoogleOptions options) => Results.Ok(new { options.Enabled }));
        google.MapPost("/challenge", async (PatientGoogleOptions options, PatientPortalAccess access, CancellationToken ct) =>
            options.Enabled
                ? Results.Ok(new { options.ClientId, Nonce = await access.CreateGoogleChallengeAsync(ct) })
                : Disabled()).RequireRateLimiting("portal-google");

        google.MapPost("/session", async (GoogleProof proof, PatientGoogleOptions options, PatientPortalAccess access,
            HttpContext context, CancellationToken ct) =>
        {
            if (!options.Enabled) return Disabled();
            var subject = await VerifyAsync(proof, context, access, ct);
            if (subject is null) return InvalidProof();
            var session = await access.SignInWithGoogleAsync(subject, ct);
            return session is null
                ? Results.Problem(statusCode: 401, detail: "Tài khoản Google chưa có quyền mở hồ sơ. Dùng mã do phòng khám cấp để liên kết.")
                : Results.Ok(session);
        }).RequireRateLimiting("portal-google");

        google.MapPost("/link", async (GoogleProof proof, PatientGoogleOptions options, PatientPortalAccess access,
            HttpContext context, CancellationToken ct) =>
        {
            if (!options.Enabled) return Disabled();
            var subject = await VerifyAsync(proof, context, access, ct);
            if (subject is null) return InvalidProof();
            var linked = await access.LinkGoogleAsync(proof.PortalToken, subject, context.Connection.RemoteIpAddress?.ToString(), ct);
            return linked ? Results.NoContent()
                : Results.Problem(statusCode: 409, detail: "Không thể liên kết tài khoản Google với hồ sơ này. Kiểm tra tài khoản và dùng mã kích hoạt mới nếu cần.");
        }).RequireRateLimiting("portal-google");
    }

    private static async Task<string?> VerifyAsync(GoogleProof proof, HttpContext context, PatientPortalAccess access, CancellationToken ct)
    {
        if (proof.Nonce is not { Length: 64 }) return null;
        var authentication = await context.AuthenticateAsync(PatientGoogleAuthentication.Scheme);
        var principal = authentication.Principal;
        var subject = principal?.FindFirstValue("sub");
        if (!authentication.Succeeded || string.IsNullOrWhiteSpace(subject) || subject.Length > 255 ||
            !string.Equals(principal?.FindFirstValue("nonce"), proof.Nonce, StringComparison.Ordinal))
            return null;

        return await access.ConsumeGoogleChallengeAsync(proof.Nonce, ct) ? subject : null;
    }

    private static IResult Disabled() =>
        Results.Problem(statusCode: 503, detail: "Đăng nhập bằng Google chưa mở. Bạn có thể dùng mã do phòng khám cấp.");

    private static IResult InvalidProof() =>
        Results.Problem(statusCode: 401, detail: "Xác thực Google đã hết hiệu lực hoặc không hợp lệ. Vui lòng thử lại.");

    public sealed record GoogleProof(string? Nonce, string? PortalToken);
}
