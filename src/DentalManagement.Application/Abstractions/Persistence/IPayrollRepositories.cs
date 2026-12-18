using DentalManagement.Domain.Payroll;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IStaffSalaryRepository
{
    Task<IReadOnlyList<StaffSalaryRecord>> GetHistoryAsync(Guid userId, CancellationToken cancellationToken);
    Task<IReadOnlyList<StaffSalaryRecord>> GetCurrentByUserIdsAsync(IEnumerable<Guid> userIds, DateOnly asOf, CancellationToken cancellationToken);
    Task<StaffSalaryRecord?> GetCurrentAsync(Guid userId, DateOnly asOf, CancellationToken cancellationToken);
    Task AddAsync(StaffSalaryRecord record, CancellationToken cancellationToken);
    Task UpdateAsync(StaffSalaryRecord record, CancellationToken cancellationToken);
}

public interface IStaffBonusRepository
{
    Task<StaffBonus?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<StaffBonus>> ListAllAsync(CancellationToken cancellationToken);
    Task<IReadOnlyList<StaffBonus>> ListByUserIdsAsync(IEnumerable<Guid> userIds, CancellationToken cancellationToken);
    Task<IReadOnlyList<StaffBonus>> ListByPeriodAsync(string period, CancellationToken cancellationToken);
    Task AddAsync(StaffBonus bonus, CancellationToken cancellationToken);
    Task UpdateAsync(StaffBonus bonus, CancellationToken cancellationToken);
}

public interface IPayrollPeriodRepository
{
    Task<PayrollPeriod?> GetAsync(string period, CancellationToken cancellationToken);
    Task<IReadOnlyList<PayrollPeriod>> ListAllAsync(CancellationToken cancellationToken);
    Task UpsertAsync(PayrollPeriod period, CancellationToken cancellationToken);
    Task ReplaceItemsAsync(string period, IEnumerable<PayrollItem> items, CancellationToken cancellationToken);
    Task<IReadOnlyList<PayrollItem>> GetItemsAsync(string period, CancellationToken cancellationToken);
}
