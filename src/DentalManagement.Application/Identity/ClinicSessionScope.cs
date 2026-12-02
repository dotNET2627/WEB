using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Domain.Identity;

namespace DentalManagement.Application.Identity;

internal static class ClinicSessionScope
{
    public static async Task<IReadOnlyList<Role>> ResolveAsync(
        User user, Guid clinicId, IClinicRepository clinics, IRoleRepository roles, CancellationToken ct)
    {
        var roleIds = user.GetRoleIdsForClinic(clinicId);
        if (clinicId == Guid.Empty || roleIds.Count == 0 ||
            await clinics.GetByIdAsync(clinicId, ct) is not { IsActive: true })
            return [];
        return await roles.GetByIdsAsync(roleIds, ct);
    }
}
