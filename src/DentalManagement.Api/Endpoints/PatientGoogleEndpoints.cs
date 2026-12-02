using DentalManagement.Api.Security;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.PatientPortal;
using static DentalManagement.Api.Endpoints.PatientExternalIdentityEndpoints;

namespace DentalManagement.Api.Endpoints;

internal static class PatientGoogleEndpoints
{
    public static void MapPatientGoogle(this RouteGroupBuilder portal)
    {
        var google = portal.MapPatientIdentityProvider("google", PatientGoogleAuthentication.Scheme,
            PatientIdentityProvider.Google, services => services.GetRequiredService<PatientGoogleOptions>().ClientId);

        google.MapPost("/link", async (ExternalProof proof, PatientGoogleOptions options, PatientPortalAccess access,
            HttpContext context, CancellationToken ct) =>
        {
            if (!options.Enabled) return Disabled();
            var subject = await VerifyAsync(proof, context, access, PatientGoogleAuthentication.Scheme,
                PatientIdentityProvider.Google, ct);
            if (subject is null) return InvalidProof();
            var patientId = Guid.TryParse(context.Request.Headers["X-Patient-Id"], out var id) ? id : (Guid?)null;
            var linked = await access.LinkGoogleAsync(proof.PortalToken, subject, patientId,
                context.Connection.RemoteIpAddress?.ToString(), ct);
            return linked ? Results.NoContent()
                : Results.Problem(statusCode: 409, detail: "Không thể liên kết Google với hồ sơ này. Kiểm tra tài khoản và mã kích hoạt.");
        }).RequireRateLimiting("portal-identity");
    }
}
