using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IExpenseRepository
{
    Task<Expense?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<Expense>> GetByClinicAsync(
        Guid clinicId,
        DateTimeOffset? from,
        DateTimeOffset? to,
        ExpenseCategory? category,
        CancellationToken cancellationToken);
    Task AddAsync(Expense expense, CancellationToken cancellationToken);
    Task ReplaceAsync(Expense expense, CancellationToken cancellationToken);
}