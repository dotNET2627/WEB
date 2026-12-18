using DentalManagement.Domain.Identity;
using DentalManagement.Application.Common;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IUserRepository
{
    Task<User?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<User>> GetByIdsAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken = default);
    Task<User?> GetByEmailAsync(string email, CancellationToken cancellationToken = default);
    Task<bool> ExistsByEmailAsync(string email, CancellationToken cancellationToken = default);
    Task<PagedResult<User>> ListAsync(PagedQuery page, string? search, Guid? clinicId, Guid? roleId, bool? isActive, CancellationToken ct);
    Task<IReadOnlyList<Guid>> ListIdsByClinicAsync(Guid clinicId, CancellationToken cancellationToken = default);
    Task AddAsync(User user, CancellationToken cancellationToken = default);
    Task UpdateLoginStateAsync(User user, CancellationToken cancellationToken = default);
    Task UpdateAsync(User user, CancellationToken cancellationToken = default);
    Task<bool> AnyWithRoleAsync(Guid roleId, CancellationToken cancellationToken = default);
}
