using DentalManagement.Application.PatientPortal;

namespace DentalManagement.Api.Endpoints;

internal static class PatientCredentialEndpoints
{
    public static void MapPatientCredentials(this RouteGroupBuilder portal)
    {
        var group = portal.MapGroup("/auth/email").RequireRateLimiting("auth-login");
        group.AddEndpointFilter(async (invocation, next) =>
        {
            invocation.HttpContext.Response.Headers.CacheControl = "private, no-store";
            return await next(invocation);
        });
        group.MapPost("/register", async (Registration request, PatientCredentials credentials, CancellationToken ct) =>
        {
            if (request.Password != request.ConfirmPassword)
                return Results.Problem(statusCode: 400, detail: "Mật khẩu xác nhận chưa khớp.");
            var result = await credentials.RegisterAsync(request.FullName, request.Email, request.Password, ct);
            return result.IsSuccess ? Results.Ok(result.Value) :
                Results.Problem(statusCode: 400, detail: result.Error!.Message);
        });
        group.MapPost("/login", async (Login request, PatientCredentials credentials, CancellationToken ct) =>
        {
            var result = await credentials.LoginAsync(request.Email, request.Password, ct);
            if (result.IsSuccess) return Results.Ok(result.Value);
            return result.Error!.Code == "portal.locked"
                ? Results.Problem(statusCode: 403, title: "portal.locked", detail: result.Error.Message)
                : Results.Problem(statusCode: 401, detail: result.Error.Message);
        });
    }

    public sealed record Registration(string? FullName, string? Email, string? Password, string? ConfirmPassword);
    public sealed record Login(string? Email, string? Password);
}
