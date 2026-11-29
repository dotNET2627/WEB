using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;

namespace DentalManagement.Api.Security;

public sealed class PermissionAuthorizationHandler : AuthorizationHandler<PermissionRequirement>
{
    public const string SuperAdminPolicy = "SuperAdmin";
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        PermissionRequirement requirement)
    {
        if (HasPermission(context.User, requirement.Permission))
            context.Succeed(requirement);

        return Task.CompletedTask;
    }

    public static bool HasPermission(ClaimsPrincipal user, string permission) =>
        IsSuperAdmin(user)
        || user.Claims.Any(c => (c.Type == "permissions" || c.Type == "permission")
            && string.Equals(c.Value, permission, StringComparison.OrdinalIgnoreCase));

    public static bool IsSuperAdmin(ClaimsPrincipal user) =>
        user.IsInRole("SuperAdmin") || user.Claims.Any(c => (c.Type == "roles" || c.Type == ClaimTypes.Role)
            && string.Equals(c.Value, "SuperAdmin", StringComparison.OrdinalIgnoreCase));
}

