using DentalManagement.Api.Extensions;
using DentalManagement.Api.Security;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.PatientPortal;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;

namespace DentalManagement.Api.Endpoints;

public static class PatientPortalEndpoints
{
    public static void MapPatientPortalEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var portal = endpoints.MapGroup("/api/v1/portal").WithTags("Patient portal");
        portal.MapPatientGoogle();
        portal.MapPatientCredentials();
        portal.MapPatientIdentityProvider("microsoft", PatientMicrosoftAuthentication.Scheme, PatientIdentityProvider.Microsoft,
            services => services.GetRequiredService<PatientMicrosoftOptions>().ClientId);

        portal.MapGet("/auth/account", async (PatientPortalAccess access, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            var account = await access.AuthenticateAccountAsync(SessionToken(context), ct);
            return account is null ? Results.Unauthorized() :
                Results.Ok(new { HasLinkedRecord = await access.HasLinkedRecordAsync(account, ct) });
        });
        portal.MapPatientOtp();
        portal.MapPost("/auth/redeem", async (RedeemInvitation request, PatientPortalAccess access, PatientGoogleOptions google, PatientOtpOptions otp,
            HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var sessionToken = SessionToken(context);
            var account = sessionToken is null ? null : await access.AuthenticateAccountAsync(sessionToken, ct);
            if (request.LinkAccount || account is not null)
            {
                if (account is null)
                    return Results.Problem(statusCode: 401, detail: "Phiên tài khoản đã hết hạn. Vui lòng đăng nhập lại.");
                return await access.LinkAccountAsync(sessionToken, request.Code, context.Connection.RemoteIpAddress?.ToString(), ct)
                    ? Results.NoContent()
                    : Results.Problem(statusCode: 409, detail: "Mã đã dùng, hết hạn hoặc tài khoản đang liên kết với hồ sơ khác. Vui lòng liên hệ phòng khám.");
            }
            if (request.LinkGoogle && !google.Enabled)
                return Results.Problem(statusCode: 503, detail: "Liên kết Google chưa mở. Bạn có thể kích hoạt hồ sơ bằng mã.");
            if (request.LinkOtp && !otp.Enabled)
                return Results.Problem(statusCode: 503, detail: "Liên kết OTP chưa mở. Bạn có thể kích hoạt hồ sơ bằng mã.");
            var session = await access.RedeemAsync(request.Code, ct, allowGoogleLink: request.LinkGoogle, allowOtpLink: request.LinkOtp);
            return session is null
                ? Results.Problem(statusCode: 401, detail: "Mã kích hoạt không hợp lệ, đã dùng hoặc hết hạn.")
                : Results.Ok(session);
        }).RequireRateLimiting("portal-access");

        portal.MapDelete("/auth/session", async (PatientPortalAccess access, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            await access.LogoutAsync(SessionToken(context), ct);
            return Results.NoContent();
        }).RequireRateLimiting("portal-access");

        var protectedPortal = portal.MapGroup("");
        protectedPortal.AddEndpointFilter(async (invocation, next) =>
        {
            var context = invocation.HttpContext;
            context.Response.Headers.CacheControl = "no-store";
            var access = context.RequestServices.GetRequiredService<PatientPortalAccess>();
            var token = SessionToken(context);
            var identity = await access.AuthenticateAsync(token, context.RequestAborted);
            if (identity is null)
            {
                if (await access.AuthenticateAccountAsync(token, context.RequestAborted) is not null)
                    return Results.Problem(statusCode: 403, title: "portal.record_required",
                        detail: "Hãy liên kết hồ sơ bệnh nhân bằng mã phòng khám cấp.");
                return Results.Problem(statusCode: 401, detail: "Phiên cổng bệnh nhân đã hết hiệu lực.");
            }
            context.Items[typeof(PatientPortalIdentity)] = identity;
            return await next(invocation);
        });

        protectedPortal.MapGet("/me", async (HttpContext context, PatientPortalService service, CancellationToken ct) =>
            await service.ProfileAsync(Identity(context), ct) is { } profile ? Results.Ok(profile) : Results.Unauthorized());
        protectedPortal.MapGet("/doctors", async (HttpContext context, PatientPortalService service, CancellationToken ct) =>
            Results.Ok(await service.DoctorsAsync(Identity(context), ct)));
        protectedPortal.MapGet("/availability", async (Guid doctorId, DateOnly date, HttpContext context,
            PatientPortalService service, CancellationToken ct) =>
        {
            var result = await service.AvailabilityAsync(Identity(context), doctorId, date, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : Problem(result.Error!);
        });
        protectedPortal.MapGet("/appointments", async (int? page, HttpContext context, PatientPortalService service, CancellationToken ct) =>
            ValidPage(page) ? Results.Ok(await service.AppointmentsAsync(Identity(context), new PagedQuery(page ?? 1, 20), ct))
                : Results.BadRequest());
        protectedPortal.MapGet("/prescriptions", async (int? page, HttpContext context, PatientPortalService service, CancellationToken ct) =>
            ValidPage(page) ? Results.Ok(await service.PrescriptionsAsync(Identity(context), new PagedQuery(page ?? 1, 20), ct))
                : Results.BadRequest());
        protectedPortal.MapPost("/appointments", async (PortalBookingRequest request, HttpContext context,
            PatientPortalService service, CancellationToken ct) =>
        {
            var result = await service.BookAsync(Identity(context), request, ct);
            return result.IsSuccess ? Results.Created("/api/v1/portal/appointments", new { id = result.Value })
                : Problem(result.Error!);
        }).RequireRateLimiting("portal-access");

        var staff = endpoints.MapGroup("/api/v1/patients/{id:guid}/portal-access").WithTags("Patient portal management");
        staff.RequireClinic();
        staff.RequireAuthorization(DefaultPermissions.Patients.PortalAccess);
        staff.MapGet("", async (Guid id, ICurrentUser actor, PatientPortalAccess service, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var result = await service.GetStateAsync(new(id, actor.ClinicId!.Value), ct);
            return result.IsSuccess ? Results.Ok(result.Value) : Problem(result.Error!);
        });
        staff.MapPost("/invite", async (Guid id, ICurrentUser actor, PatientPortalAccess service, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var result = await service.IssueAsync(new(id, actor.ClinicId!.Value), actor.UserId!.Value,
                context.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.Ok(result.Value) : Problem(result.Error!);
        });
        staff.MapDelete("", async (Guid id, ICurrentUser actor, PatientPortalAccess service, HttpContext context, CancellationToken ct) =>
        {
            var result = await service.RevokeAsync(new(id, actor.ClinicId!.Value), actor.UserId!.Value,
                context.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.NoContent() : Problem(result.Error!);
        });
    }

    internal static string? SessionToken(HttpContext context)
    {
        var header = context.Request.Headers.Authorization.ToString();
        return header.StartsWith("Portal ", StringComparison.OrdinalIgnoreCase) ? header[7..] : null;
    }

    private static PatientPortalIdentity Identity(HttpContext context) =>
        (PatientPortalIdentity)context.Items[typeof(PatientPortalIdentity)]!;

    private static bool ValidPage(int? page) => page is null or >= 1 and <= (int.MaxValue / 20);
    private static IResult Problem(Error error) => Results.Problem(
        statusCode: error.Code.EndsWith(".not_found", StringComparison.Ordinal) ? 404 :
            error.Code == "appointment.conflict" ? 409 : 400, title: error.Code, detail: error.Message);

    public sealed record RedeemInvitation(string? Code, bool LinkGoogle = false, bool LinkOtp = false, bool LinkAccount = false);
}
