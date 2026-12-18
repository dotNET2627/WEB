using DentalManagement.Domain.Payroll;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IStaffSalaryRepository
{
    Task<IReadOnlyList<StaffSalary>> GetByUserIdsAsync(IEnumerable<Guid> userIds, CancellationToken cancellationToken);
    Task UpsertAsync(StaffSalary salary, CancellationToken cancellationToken);
}

public interface IStaffBonusRepository
{
    Task<StaffBonus?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<StaffBonus>> ListAllAsync(CancellationToken cancellationToken);
    Task<IReadOnlyList<StaffBonus>> ListByUserIdsAsync(IEnumerable<Guid> userIds, CancellationToken cancellationToken);
    Task AddAsync(StaffBonus bonus, CancellationToken cancellationToken);
    Task UpdateAsync(StaffBonus bonus, CancellationToken cancellationToken);
    Task DeleteAsync(Guid id, CancellationToken cancellationToken);
}
