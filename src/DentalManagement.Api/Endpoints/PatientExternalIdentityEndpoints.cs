using System.Security.Claims;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.PatientPortal;
using Microsoft.AspNetCore.Authentication;

namespace DentalManagement.Api.Endpoints;

internal static class PatientExternalIdentityEndpoints
{
    public static RouteGroupBuilder MapPatientIdentityProvider(this RouteGroupBuilder portal, string name,
        string scheme, PatientIdentityProvider provider, Func<IServiceProvider, string?> getClientId)
    {
        var group = portal.MapGroup($"/auth/{name}").WithTags("Patient identity");
        group.AddEndpointFilter(async (invocation, next) =>
        {
            invocation.HttpContext.Response.Headers.CacheControl = "private, no-store";
            return await next(invocation);
        });

        group.MapGet("/config", (HttpContext context) => Results.Ok(new
        {
            Enabled = !string.IsNullOrEmpty(getClientId(context.RequestServices))
        }));
        group.MapPost("/challenge", async (HttpContext context, PatientPortalAccess access, CancellationToken ct) =>
            getClientId(context.RequestServices) is { Length: > 0 } clientId
                ? Results.Ok(new { ClientId = clientId, Nonce = await access.CreateExternalChallengeAsync(provider, ct) })
                : Disabled()).RequireRateLimiting("portal-identity");

        foreach (var register in new[] { false, true })
        {
            group.MapPost(register ? "/register" : "/session", async (ExternalProof proof,
                PatientPortalAccess access, HttpContext context, CancellationToken ct) =>
            {
                if (string.IsNullOrEmpty(getClientId(context.RequestServices))) return Disabled();
                var subject = await VerifyAsync(proof, context, access, scheme, provider, ct);
                if (subject is null) return InvalidProof();
                if (await access.IsAccountLockedAsync(provider, subject, ct))
                    return Results.Problem(statusCode: 403, title: "portal.locked",
                        detail: "Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám.");
                var session = await access.StartAccountSessionAsync(provider, subject, register, ct);
                return session is null
                    ? Results.Problem(statusCode: 401, title: "portal.account_not_registered",
                        detail: "Bạn chưa có tài khoản cổng bệnh nhân. Hãy chọn Đăng ký tài khoản.")
                    : Results.Ok(session);
            }).RequireRateLimiting("portal-identity");
        }

        return group;
    }

    internal static async Task<string?> VerifyAsync(ExternalProof proof, HttpContext context, PatientPortalAccess access,
        string scheme, PatientIdentityProvider provider, CancellationToken ct)
    {
        if (proof.Nonce is not { Length: 64 }) return null;
        var authentication = await context.AuthenticateAsync(scheme);
        var principal = authentication.Principal;
        var subject = principal?.FindFirstValue("sub");
        if (!authentication.Succeeded || string.IsNullOrWhiteSpace(subject) || subject.Length > 255 ||
            !string.Equals(principal?.FindFirstValue("nonce"), proof.Nonce, StringComparison.Ordinal))
            return null;

        return await access.ConsumeExternalChallengeAsync(provider, proof.Nonce, ct) ? subject : null;
    }

    internal static IResult Disabled() =>
        Results.Problem(statusCode: 503, detail: "Phương thức đăng nhập này chưa được cấu hình.");

    internal static IResult InvalidProof() =>
        Results.Problem(statusCode: 401, detail: "Phiên xác thực không hợp lệ hoặc đã hết hạn. Hãy thử lại.");

    public sealed record ExternalProof(string? Nonce, string? PortalToken);
}
