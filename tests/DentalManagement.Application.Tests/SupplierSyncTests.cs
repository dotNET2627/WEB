using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Inventory;
using Xunit;

namespace DentalManagement.Application.Tests;

public class SupplierSyncTests
{
    [Fact]
    public async Task UpdateSupplierName_RenamesMatchingInventoryItemCompany()
    {
        var clinic = Guid.NewGuid();
        var now = new DateTimeOffset(2026, 12, 19, 3, 0, 0, TimeSpan.Zero);
        var supplier = new Supplier(Guid.NewGuid(), clinic, "Công ty A", null, null, null, null, true, now, now);
        var supplierRepo = new FakeSupplierRepo([supplier]);
        var item1 = InventoryItem.Create(clinic, "VT-1", "Vật tư 1", "Loại", "Hộp", 0, null, now).Value!;
        item1.SetCompany("Công ty A");
        var item2 = InventoryItem.Create(clinic, "VT-2", "Vật tư 2", "Loại", "Hộp", 0, null, now).Value!;
        item2.SetCompany("Công ty khác");
        var itemRepo = new FakeItemRepo([item1, item2]);
        var service = new SupplierService(supplierRepo, itemRepo, new PassThroughTx(), new StubClock(now));

        var result = await service.SaveAsync(clinic, supplier.Id,
            new SaveSupplierRequest("Công ty B", null, null, null, null, true), CancellationToken.None);

        Assert.True(result.IsSuccess, result.Error?.Message);
        Assert.Equal("Công ty B", supplierRepo.Items.Single().Name);
        Assert.Equal("Công ty B", itemRepo.Items.Single(i => i.Id == item1.Id).Company);
        Assert.Equal("Công ty khác", itemRepo.Items.Single(i => i.Id == item2.Id).Company);
    }

    private sealed class PassThroughTx : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);
    }

    private sealed class FakeSupplierRepo(IEnumerable<Supplier> initial) : ISupplierRepository
    {
        public List<Supplier> Items { get; } = [.. initial];
        public Task<Supplier?> GetAsync(Guid clinicId, Guid id, CancellationToken ct) =>
            Task.FromResult(Items.FirstOrDefault(s => s.ClinicId == clinicId && s.Id == id));
        public Task<PagedResult<Supplier>> ListAsync(Guid clinicId, string? search, bool activeOnly, PagedQuery query, CancellationToken ct) =>
            Task.FromResult(new PagedResult<Supplier>(Items, 1, 20, Items.Count));
        public Task SaveAsync(Supplier supplier, bool isNew, CancellationToken ct)
        {
            var index = Items.FindIndex(s => s.Id == supplier.Id);
            if (index >= 0) Items[index] = supplier;
            else Items.Add(supplier);
            return Task.CompletedTask;
        }
    }

    private sealed class FakeItemRepo(IEnumerable<InventoryItem> initial) : IInventoryItemRepository
    {
        public List<InventoryItem> Items { get; } = [.. initial];
        public Task<InventoryItem?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(Items.FirstOrDefault(i => i.Id == id));
        public Task<bool> ExistsByCodeAsync(Guid clinicId, string code, Guid? excludingId, CancellationToken ct) =>
            Task.FromResult(Items.Any(i => i.ClinicId == clinicId && i.Code.Equals(code, StringComparison.OrdinalIgnoreCase) && i.Id != excludingId));
        public Task<IReadOnlyList<InventoryItem>> ListByClinicAsync(Guid clinicId, string? search, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<InventoryItem>>(Items.Where(i => i.ClinicId == clinicId).ToList());
        public Task AddAsync(InventoryItem item, CancellationToken ct) { Items.Add(item); return Task.CompletedTask; }
        public Task ReplaceAsync(InventoryItem item, CancellationToken ct)
        {
            var index = Items.FindIndex(i => i.Id == item.Id);
            if (index >= 0) Items[index] = item;
            return Task.CompletedTask;
        }
    }
}
