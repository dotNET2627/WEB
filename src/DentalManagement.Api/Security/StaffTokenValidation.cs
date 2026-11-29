using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using DentalManagement.Application.Abstractions.Persistence;
using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace DentalManagement.Api.Security;

internal static class StaffTokenValidation
{
    public static async Task ValidateAsync(TokenValidatedContext context)
    {
        var principal = context.Principal;
        if (principal is null ||
            !Guid.TryParse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId) ||
            !Guid.TryParse(principal.FindFirstValue("clinicId"), out var clinicId))
        {
            context.Fail("Invalid staff identity.");
            return;
        }

        var services = context.HttpContext.RequestServices;
        var ct = context.HttpContext.RequestAborted;
        var users = services.GetRequiredService<IUserRepository>();
        var user = await users.GetByIdAsync(userId, ct);
        var claim = principal.FindFirstValue("sessionVersion");
        var version = claim is null ? 0 : long.TryParse(claim, out var parsed) ? parsed : -1;
        if (user is not { IsActive: true } || user.SessionVersion != version)
        {
            context.Fail("Staff session is no longer valid.");
            return;
        }

        var repository = services.GetRequiredService<IRoleRepository>();
        var roles = await repository.GetByIdsAsync(user.GetRoleIdsForClinic(clinicId), ct);
        var names = roles.Select(role => role.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var permissions = roles.SelectMany(role => role.Permissions).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (!names.SetEquals(principal.FindAll(claim => claim.Type is "roles" or ClaimTypes.Role).Select(claim => claim.Value)) ||
            !permissions.SetEquals(principal.FindAll(claim => claim.Type is "permissions" or "permission").Select(claim => claim.Value)))
            context.Fail("Staff permissions have changed. Refresh the access token.");
    }
}
