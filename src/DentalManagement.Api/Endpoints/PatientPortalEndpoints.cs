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

        portal.MapGet("/clinics", async (IClinicRepository clinics, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var items = await clinics.GetAllAsync(true, ct);
            return Results.Ok(items.Select(clinic => new { clinic.Id, clinic.Name }));
        }).RequireRateLimiting("portal-identity");

        portal.MapPost("/auth/patient", async (RecordLoginRequest request, PatientRecordLogin login,
            HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            var result = await login.RunAsync(request, context.Connection.RemoteIpAddress?.ToString(), ct);
            if (result.IsFailure)
                return Results.Problem(statusCode: result.Error!.Code switch
                {
                    "invalid" => 401, "verification" or "locked" => 403, "unavailable" => 503, _ => 400
                }, detail: result.Error.Message);
            return result.Value!.Session is { } session ? Results.Ok(session) : Results.Ok(result.Value);
        }).RequireRateLimiting("portal-access");

        portal.MapPost("/auth/email/code", async (PortalEmail request, PatientPortalAccess service,
            IPortalEmailSender sender, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            var result = await service.SendEmailCodeAsync(SessionToken(context), request.Email,
                context.Connection.RemoteIpAddress?.ToString(), sender, ct);
            if (result.IsSuccess) return Results.NoContent();
            var error = result.Error!;
            return Results.Problem(statusCode: error.Code switch
            {
                "portal.unauthorized" => 401,
                "portal.mail_unavailable" => 503,
                "portal.no_approval" => 409,
                _ => 400
            }, detail: error.Message);
        }).RequireRateLimiting("portal-access");

        portal.MapGet("/auth/account", async (PatientPortalAccess access, PortalProfileResolver resolver,
            IPatientAccountRepository accounts, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            var account = await access.AuthenticateAccountAsync(SessionToken(context), ct);
            if (account is null)
            {
                var direct = await access.AuthenticateAsync(SessionToken(context), ct);
                return direct is null ? Results.Unauthorized() : Results.Ok(new { HasLinkedRecord = true });
            }
            var locked = await access.IsAccountLockedAsync(account, ct);
            var resolved = locked ? PortalAccessResult.RecordRequired() : await resolver.ResolveAccountAsync(account, PatientId(context), ct);
            if (!locked && PatientId(context) is not null && resolved.Status == PortalAccessStatus.ProfileNotFound)
                resolved = await resolver.ResolveAccountAsync(account, null, ct);
            return Results.Ok(new
            {
                FullName = await accounts.FindFullNameAsync(account, ct),
                HasLinkedRecord = resolved.Status is PortalAccessStatus.Authenticated or PortalAccessStatus.ProfileRequired,
                ProfileRequired = resolved.Status == PortalAccessStatus.ProfileRequired,
                Profiles = resolved.Profiles ?? [],
                Locked = locked
            });
        });
        portal.MapGet("/profiles", async (PatientPortalAccess access, PortalProfileResolver resolver,
            HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            var account = await access.AuthenticateAccountAsync(SessionToken(context), ct);
            if (account is null) return Results.Unauthorized();
            var selected = PatientId(context);
            var profiles = await resolver.ListAsync(account, ct);
            return Results.Ok(new
            {
                ActivePatientId = selected is { } id && profiles.Any(profile => profile.PatientId == id) ? id : (Guid?)null,
                Profiles = profiles
            });
        });
        portal.MapPost("/profiles/{patientId:guid}/select", async (Guid patientId, PatientPortalAccess access,
            HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "private, no-store";
            var result = await access.SelectAsync(SessionToken(context), patientId, ct);
            var profile = result.Profiles?.FirstOrDefault(item => item.PatientId == patientId);
            return result.Status == PortalAccessStatus.Authenticated && profile is not null
                ? Results.Ok(profile)
                : Results.Problem(statusCode: result.Status == PortalAccessStatus.Unauthorized ? 401 : 404,
                    title: "portal.profile_not_found", detail: "Hồ sơ không thuộc tài khoản này hoặc đã bị thu hồi.");
        }).RequireRateLimiting("portal-access");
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
                    : Results.Problem(statusCode: 409, detail: "Mã đã dùng, hết hạn hoặc hồ sơ không còn hiệu lực. Vui lòng liên hệ phòng khám.");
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

        portal.MapPost("/auth/profile", async (CreateProfileRequest request, PatientOnboarding onboarding,
            HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var result = await onboarding.CreateAsync(SessionToken(context),
                new CreatePortalProfileCommand(request.ClinicId, request.FullName, request.PhoneNumber,
                    request.DateOfBirth, request.Consent),
                context.Connection.RemoteIpAddress?.ToString(), ct);
            if (result.IsSuccess) return Results.NoContent();
            var status = result.Error!.Code switch
            {
                "portal.unauthorized" => 401,
                "portal.profile_exists" => 409,
                "portal.locked" => 403,
                _ => 400
            };
            return Results.Problem(statusCode: status, title: result.Error.Code, detail: result.Error.Message);
        }).RequireRateLimiting("portal-access");

        var protectedPortal = portal.MapGroup("");
        protectedPortal.AddEndpointFilter(async (invocation, next) =>
        {
            var context = invocation.HttpContext;
            context.Response.Headers.CacheControl = "no-store";
            var resolver = context.RequestServices.GetRequiredService<PortalProfileResolver>();
            var token = SessionToken(context);
            var result = await resolver.ResolveAsync(token, PatientId(context), context.RequestAborted);
            switch (result.Status)
            {
                case PortalAccessStatus.Authenticated:
                    context.Items[typeof(PatientPortalIdentity)] = result.Identity;
                    return await next(invocation);
                case PortalAccessStatus.ProfileRequired:
                    return Results.Problem(statusCode: 409, title: "portal.profile_required",
                        detail: "Tài khoản đang quản lý nhiều hồ sơ. Hãy chọn hồ sơ trước khi tiếp tục.",
                        extensions: new Dictionary<string, object?> { ["profiles"] = result.Profiles });
                case PortalAccessStatus.RecordRequired:
                    return Results.Problem(statusCode: 403, title: "portal.record_required",
                        detail: "Hãy liên kết hồ sơ bệnh nhân bằng mã phòng khám cấp.");
                case PortalAccessStatus.ProfileNotFound:
                    return Results.Problem(statusCode: 404, title: "portal.profile_not_found",
                        detail: "Hồ sơ đã chọn không thuộc tài khoản này hoặc đã bị thu hồi.");
                default:
                    return Results.Problem(statusCode: 401, detail: "Phiên cổng bệnh nhân đã hết hiệu lực.");
            }
        });

        protectedPortal.MapGet("/me", async (HttpContext context, PatientPortalService service, CancellationToken ct) =>
            await service.ProfileAsync(Identity(context), ct) is { } profile ? Results.Ok(profile) : Results.Unauthorized());
        protectedPortal.MapGet("/doctors", async (Guid? clinicId, HttpContext context, PatientPortalService service, CancellationToken ct) =>
            Results.Ok(await service.DoctorsAsync(Identity(context), clinicId, ct)));
        protectedPortal.MapGet("/availability", async (Guid doctorId, DateOnly date, Guid? clinicId, HttpContext context,
            PatientPortalService service, CancellationToken ct) =>
        {
            var result = await service.AvailabilityAsync(Identity(context), doctorId, date, ct, clinicId);
            return result.IsSuccess ? Results.Ok(result.Value) : Problem(result.Error!);
        });
        protectedPortal.MapGet("/appointments", async (int? page, HttpContext context, PatientPortalService service, CancellationToken ct) =>
            ValidPage(page) ? Results.Ok(await service.AppointmentsAsync(Identity(context), new PagedQuery(page ?? 1, 20), ct))
                : Results.BadRequest());
        protectedPortal.MapGet("/prescriptions", async (int? page, HttpContext context, PatientPortalService service, CancellationToken ct) =>
            ValidPage(page) ? Results.Ok(await service.PrescriptionsAsync(Identity(context), new PagedQuery(page ?? 1, 20), ct))
                : Results.BadRequest());
        protectedPortal.MapGet("/medical-history", async (HttpContext context, PatientPortalService service, CancellationToken ct) =>
            Results.Ok(await service.MedicalHistoryAsync(Identity(context), ct)));
        protectedPortal.MapGet("/odontogram", async (HttpContext context, PatientPortalService service, CancellationToken ct) =>
            Results.Ok(await service.OdontogramAsync(Identity(context), ct)));
        protectedPortal.MapGet("/treatment-plans", async (HttpContext context, PatientPortalService service, CancellationToken ct) =>
            Results.Ok(await service.TreatmentPlansAsync(Identity(context), ct)));
        protectedPortal.MapGet("/treatment-progress", async (HttpContext context, PatientPortalService service, CancellationToken ct) =>
            Results.Ok(await service.TreatmentProgressAsync(Identity(context), ct)));
        protectedPortal.MapGet("/invoices", async (int? page, HttpContext context, PatientPortalService service, CancellationToken ct) =>
            ValidPage(page) ? Results.Ok(await service.InvoicesAsync(Identity(context), new PagedQuery(page ?? 1, 20), ct))
                : Results.BadRequest());
        protectedPortal.MapPost("/patient/clinics/{clinicId:guid}", async (Guid clinicId, HttpContext context,
            PatientPortalService service, CancellationToken ct) =>
        {
            var result = await service.JoinClinicAsync(Identity(context), clinicId, ct);
            return result.IsSuccess ? Results.NoContent() : Problem(result.Error!);
        }).RequireRateLimiting("portal-access");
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
        staff.MapPost("/email", async (Guid id, PortalEmail request, ICurrentUser actor, PatientPortalAccess service,
            HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var result = await service.ApproveEmailAsync(new(id, actor.ClinicId!.Value), request.Email,
                actor.UserId!.Value, context.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.NoContent() : Problem(result.Error!);
        });
        staff.MapPost("/invite", async (Guid id, ICurrentUser actor, PatientPortalAccess service, HttpContext context, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var result = await service.IssueAsync(new(id, actor.ClinicId!.Value), actor.UserId!.Value,
                context.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.Ok(result.Value) : Problem(result.Error!);
        });
        staff.MapPut("/lock", async (Guid id, PortalLock request, ICurrentUser actor, PatientPortalAccess service,
            HttpContext context, CancellationToken ct) =>
        {
            var result = await service.SetLockedAsync(new(id, actor.ClinicId!.Value), request.Locked,
                actor.UserId!.Value, context.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.NoContent() : Problem(result.Error!);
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

    private static Guid? PatientId(HttpContext context) =>
        Guid.TryParse(context.Request.Headers["X-Patient-Id"], out var id) ? id : null;

    private static PatientPortalIdentity Identity(HttpContext context) =>
        (PatientPortalIdentity)context.Items[typeof(PatientPortalIdentity)]!;

    private static bool ValidPage(int? page) => page is null or >= 1 and <= (int.MaxValue / 20);
    private static IResult Problem(Error error) => Results.Problem(
        statusCode: error.Code.EndsWith(".not_found", StringComparison.Ordinal) ? 404 :
            error.Code == "appointment.conflict" ? 409 : 400, title: error.Code, detail: error.Message);

    public sealed record PortalEmail(string? Email);
    public sealed record PortalLock(bool Locked);
    public sealed record RedeemInvitation(string? Code, bool LinkGoogle = false, bool LinkOtp = false, bool LinkAccount = false);
    public sealed record CreateProfileRequest(Guid ClinicId, string? FullName, string? PhoneNumber,
        DateOnly? DateOfBirth, bool Consent);
}
