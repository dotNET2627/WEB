using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Domain.Inventory;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IStockDocumentRepository
{
    Task<StockDocument?> GetAsync(Guid id, CancellationToken ct);
    Task<IReadOnlyCollection<StockBalance>> BalancesAsync(Guid clinicId, DateOnly? from, DateOnly? to, CancellationToken ct);
    Task<PagedResult<StockDocument>> ListAsync(Guid clinicId, StockDocumentKind? kind, PagedQuery query, CancellationToken ct, Guid? patientId = null);
    Task AddAsync(StockDocument document, string fingerprint, CancellationToken ct);
    Task<string?> GetFingerprintAsync(Guid id, CancellationToken ct);
    Task UpdateAsync(StockDocument document, CancellationToken ct);
}

public interface ISupplierRepository
{
    Task<Supplier?> GetAsync(Guid clinicId, Guid id, CancellationToken ct);
    Task<PagedResult<Supplier>> ListAsync(Guid clinicId, string? search, bool activeOnly, PagedQuery query, CancellationToken ct);
    Task SaveAsync(Supplier supplier, bool isNew, CancellationToken ct);
}

public sealed class DuplicateStockRecordException(Exception cause) : Exception("A stock record already exists.", cause);
