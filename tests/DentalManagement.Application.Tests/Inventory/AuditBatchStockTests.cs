using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Inventory.Audits;
using DentalManagement.Domain.Inventory;
using Xunit;

namespace DentalManagement.Application.Tests.Inventory;

public sealed class AuditBatchStockTests
{
    [Fact]
    public async Task AuditBatchStock_AdjustsQuantityAndRecordsAdjustmentTransaction()
    {
        var now = new DateTimeOffset(2026, 11, 27, 10, 0, 0, TimeSpan.Zero);
        var clinicId = Guid.NewGuid();
        var batch = new InventoryBatch(Guid.NewGuid(), clinicId, Guid.NewGuid(), "LOT-AUD", new DateOnly(2027, 8, 1), 20, 15000m, now);
        var batchRepo = new InMemoryBatchRepository([batch]);
        var txRepo = new InMemoryTransactionRepository();
        var handler = new AuditBatchStockHandler(batchRepo, txRepo, new SerializedTransactionRunner(), new FixedClock(now));

        var result = await handler.Handle(
            new AuditBatchStockCommand(clinicId, batch.Id, 17, "Hao hụt kiểm kê cuối tháng"),
            CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(20, result.Value!.PreviousQuantity);
        Assert.Equal(17, result.Value.ActualQuantity);
        Assert.Equal(-3, result.Value.Delta);
        Assert.Equal(17, batch.QuantityOnHand);
        var transaction = Assert.Single(txRepo.Transactions);
        Assert.Equal(InventoryTransactionType.Adjustment, transaction.Type);
        Assert.Equal(3, transaction.Quantity);
    }

    private sealed class FixedClock(DateTimeOffset now) : IClock
    {
        public DateTimeOffset UtcNow => now;
    }

    private sealed class SerializedTransactionRunner : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken cancellationToken) =>
            action(cancellationToken);

        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken cancellationToken) =>
            action(cancellationToken);
    }

    private sealed class InMemoryBatchRepository(List<InventoryBatch> batches) : IInventoryBatchRepository
    {
        public Task<InventoryBatch?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(batches.FirstOrDefault(batch => batch.Id == id));

        public Task<IReadOnlyList<InventoryBatch>> ListByItemAsync(Guid clinicId, Guid inventoryItemId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<InventoryBatch>>(
                batches.Where(batch => batch.ClinicId == clinicId && batch.InventoryItemId == inventoryItemId).ToList());

        public Task<IReadOnlyList<InventoryBatch>> ListByClinicAsync(Guid clinicId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<InventoryBatch>>(batches.Where(batch => batch.ClinicId == clinicId).ToList());

        public Task<IReadOnlyList<InventoryBatch>> ListAvailableFefoAsync(
            Guid clinicId, Guid inventoryItemId, DateOnly today, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<InventoryBatch>>(
                batches.Where(batch => batch.ClinicId == clinicId && batch.InventoryItemId == inventoryItemId &&
                    batch.QuantityOnHand > 0 && batch.ExpirationDate >= today).ToList());

        public Task AddAsync(InventoryBatch batch, CancellationToken cancellationToken)
        {
            batches.Add(batch);
            return Task.CompletedTask;
        }

        public Task ReplaceAsync(InventoryBatch batch, CancellationToken cancellationToken) =>
            Task.CompletedTask;
    }

    private sealed class InMemoryTransactionRepository : IInventoryTransactionRepository
    {
        public List<InventoryTransaction> Transactions { get; } = [];

        public Task<IReadOnlyList<InventoryTransaction>> ListByClinicAsync(
            Guid clinicId, Guid? inventoryItemId, InventoryTransactionType? type, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<InventoryTransaction>>(Transactions);

        public Task AddAsync(InventoryTransaction transaction, CancellationToken cancellationToken)
        {
            Transactions.Add(transaction);
            return Task.CompletedTask;
        }
    }
}
