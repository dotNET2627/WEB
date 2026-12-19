using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Expenses.CancelExpense;
using DentalManagement.Application.Expenses.CreateExpense;
using DentalManagement.Application.Expenses.GetExpense;
using DentalManagement.Application.Expenses.ListExpenses;
using DentalManagement.Application.Expenses.UpdateExpense;
using DentalManagement.Application.Inventory.Batches.ConsumeStockFefo;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Application.Reports.FinancialDashboard;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Financial;
using DentalManagement.Domain.Identity;
using DentalManagement.Domain.Inventory;
using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Application.Tests;

public class ExpenseAndStockSyncTests
{
    private sealed class InMemoryExpenseRepo : IExpenseRepository
    {
        public List<Expense> Items { get; } = [];

        public Task<Expense?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(Items.FirstOrDefault(e => e.Id == id));

        public Task<Expense?> GetBySourceAsync(Guid clinicId, ExpenseSourceType sourceType, Guid sourceId, CancellationToken cancellationToken) =>
            Task.FromResult(Items.FirstOrDefault(e => e.ClinicId == clinicId && e.SourceType == sourceType && e.SourceId == sourceId));

        public Task<IReadOnlyList<Expense>> GetByClinicAsync(
            Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, ExpenseCategory? category, CancellationToken cancellationToken)
        {
            var result = Items.Where(e =>
                e.ClinicId == clinicId &&
                (!from.HasValue || e.ExpenseDate >= from.Value.ToUniversalTime()) &&
                (!to.HasValue || e.ExpenseDate <= to.Value.ToUniversalTime()) &&
                (!category.HasValue || e.Category == category.Value))
                .OrderByDescending(e => e.ExpenseDate)
                .ToList();
            return Task.FromResult<IReadOnlyList<Expense>>(result);
        }

        public Task<string> GenerateNextVoucherNumberAsync(Guid clinicId, DateTimeOffset expenseDate, CancellationToken cancellationToken)
        {
            var prefix = $"PC-{expenseDate.ToOffset(TimeSpan.FromHours(7)):yyyyMM}-";
            var count = Items.Count(e => e.ClinicId == clinicId && e.VoucherNumber.StartsWith(prefix, StringComparison.Ordinal));
            return Task.FromResult($"{prefix}{count + 1:D4}");
        }

        public Task AddAsync(Expense expense, CancellationToken cancellationToken)
        {
            if (expense.SourceId.HasValue && Items.Any(e =>
                e.ClinicId == expense.ClinicId && e.SourceType == expense.SourceType && e.SourceId == expense.SourceId))
                throw new InvalidOperationException("Duplicate expense for same source.");
            Items.Add(expense);
            return Task.CompletedTask;
        }

        public Task ReplaceAsync(Expense expense, CancellationToken cancellationToken)
        {
            var idx = Items.FindIndex(e => e.Id == expense.Id);
            if (idx >= 0) Items[idx] = expense;
            return Task.CompletedTask;
        }
    }

    private sealed class InMemoryStockDocumentRepo : IStockDocumentRepository
    {
        private readonly Dictionary<Guid, (StockDocument Doc, string Fingerprint)> _store = new();

        public Task<StockDocument?> GetAsync(Guid id, CancellationToken ct) =>
            Task.FromResult(_store.TryGetValue(id, out var entry) ? entry.Doc : null);

        public Task<IReadOnlyCollection<StockBalance>> BalancesAsync(Guid clinicId, DateOnly? from, DateOnly? to, CancellationToken ct) =>
            Task.FromResult<IReadOnlyCollection<StockBalance>>([]);

        public Task<PagedResult<StockDocument>> ListAsync(Guid clinicId, StockDocumentKind? kind, PagedQuery query, CancellationToken ct, Guid? patientId = null)
        {
            var list = _store.Values.Select(v => v.Doc)
                .Where(d => d.ClinicId == clinicId && (!kind.HasValue || d.Kind == kind.Value))
                .ToArray();
            return Task.FromResult(new PagedResult<StockDocument>(list, 1, 100, list.Length));
        }

        public Task AddAsync(StockDocument document, string fingerprint, CancellationToken ct)
        {
            if (_store.ContainsKey(document.Id))
                throw new DuplicateStockRecordException(new Exception("duplicate"));
            _store[document.Id] = (document, fingerprint);
            return Task.CompletedTask;
        }

        public Task<string?> GetFingerprintAsync(Guid id, CancellationToken ct) =>
            Task.FromResult(_store.TryGetValue(id, out var entry) ? entry.Fingerprint : null);

        public Task UpdateAsync(StockDocument document, CancellationToken ct)
        {
            var fp = _store.TryGetValue(document.Id, out var entry) ? entry.Fingerprint : "";
            _store[document.Id] = (document, fp);
            return Task.CompletedTask;
        }
    }

    private sealed class InMemorySupplierRepo : ISupplierRepository
    {
        public List<Supplier> Items { get; } = [];
        public Task<Supplier?> GetAsync(Guid clinicId, Guid id, CancellationToken ct) =>
            Task.FromResult(Items.FirstOrDefault(s => s.ClinicId == clinicId && s.Id == id));
        public Task<PagedResult<Supplier>> ListAsync(Guid clinicId, string? search, bool activeOnly, PagedQuery query, CancellationToken ct) =>
            Task.FromResult(new PagedResult<Supplier>(Items.Where(s => s.ClinicId == clinicId).ToArray(), 1, 100, Items.Count));
        public Task SaveAsync(Supplier supplier, bool isNew, CancellationToken ct) { Items.Add(supplier); return Task.CompletedTask; }
    }

    private sealed class InMemoryItemRepo : IInventoryItemRepository
    {
        public List<InventoryItem> Items { get; } = [];
        public Task<InventoryItem?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(Items.FirstOrDefault(i => i.Id == id));
        public Task<bool> ExistsByCodeAsync(Guid clinicId, string code, Guid? excludingId, CancellationToken ct) => Task.FromResult(false);
        public Task<IReadOnlyList<InventoryItem>> ListByClinicAsync(Guid clinicId, string? search, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<InventoryItem>>(Items.Where(i => i.ClinicId == clinicId).ToList());
        public Task AddAsync(InventoryItem item, CancellationToken ct) { Items.Add(item); return Task.CompletedTask; }
        public Task ReplaceAsync(InventoryItem item, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class InMemoryBatchRepo : IInventoryBatchRepository
    {
        public List<InventoryBatch> Items { get; } = [];
        public Task<InventoryBatch?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(Items.FirstOrDefault(b => b.Id == id));
        public Task<IReadOnlyList<InventoryBatch>> ListByItemAsync(Guid clinicId, Guid itemId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<InventoryBatch>>(Items.Where(b => b.ClinicId == clinicId && b.InventoryItemId == itemId).ToList());
        public Task<IReadOnlyList<InventoryBatch>> ListByClinicAsync(Guid clinicId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<InventoryBatch>>(Items.Where(b => b.ClinicId == clinicId).ToList());
        public Task<IReadOnlyList<InventoryBatch>> ListAvailableFefoAsync(Guid clinicId, Guid itemId, DateOnly today, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<InventoryBatch>>(Items.Where(b => b.ClinicId == clinicId && b.InventoryItemId == itemId && b.QuantityOnHand > 0 && b.ExpirationDate >= today).ToList());
        public Task AddAsync(InventoryBatch batch, CancellationToken ct) { Items.Add(batch); return Task.CompletedTask; }
        public Task ReplaceAsync(InventoryBatch batch, CancellationToken ct)
        {
            var idx = Items.FindIndex(b => b.Id == batch.Id);
            if (idx >= 0) Items[idx] = batch;
            return Task.CompletedTask;
        }
    }

    private sealed class InMemoryTxLedgerRepo : IInventoryTransactionRepository
    {
        public List<InventoryTransaction> Items { get; } = [];
        public Task<IReadOnlyList<InventoryTransaction>> ListByClinicAsync(Guid clinicId, Guid? itemId, InventoryTransactionType? type, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<InventoryTransaction>>(Items.Where(t => t.ClinicId == clinicId).ToList());
        public Task AddAsync(InventoryTransaction tx, CancellationToken ct) { Items.Add(tx); return Task.CompletedTask; }
    }

    private sealed class InMemoryClinicRepo(params Clinic[] clinics) : IClinicRepository
    {
        public Task<Clinic?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(clinics.FirstOrDefault(c => c.Id == id));
        public Task<IReadOnlyList<Clinic>> GetAllAsync(bool activeOnly, CancellationToken ct) => Task.FromResult<IReadOnlyList<Clinic>>(clinics);
        public Task<PagedResult<Clinic>> GetPagedAsync(int page, int pageSize, string? searchTerm, bool? activeOnly, CancellationToken ct) =>
            Task.FromResult(new PagedResult<Clinic>(clinics, 1, 10, clinics.Length));
        public Task<bool> NameExistsAsync(string name, Guid? excludeId, CancellationToken ct) => Task.FromResult(false);
        public Task AddAsync(Clinic clinic, CancellationToken ct) => Task.CompletedTask;
        public Task ReplaceAsync(Clinic clinic, CancellationToken ct) => Task.CompletedTask;
        public Task DeleteAsync(Guid id, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class InMemoryUserRepo(params User[] users) : IUserRepository
    {
        public Task<User?> GetByIdAsync(Guid id, CancellationToken ct = default) => Task.FromResult(users.FirstOrDefault(u => u.Id == id));
        public Task<IReadOnlyList<User>> GetByIdsAsync(IEnumerable<Guid> ids, CancellationToken ct = default)
        {
            var set = ids.ToHashSet();
            return Task.FromResult<IReadOnlyList<User>>(users.Where(u => set.Contains(u.Id)).ToList());
        }
        public Task<User?> GetByEmailAsync(string email, CancellationToken ct = default) => Task.FromResult<User?>(null);
        public Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default) => Task.FromResult(false);
        public Task<PagedResult<User>> ListAsync(PagedQuery page, string? search, Guid? clinicId, Guid? roleId, bool? isActive, CancellationToken ct) =>
            Task.FromResult(new PagedResult<User>(users, 1, 10, users.Length));
        public Task<IReadOnlyList<Guid>> ListIdsByClinicAsync(Guid clinicId, CancellationToken ct = default) => Task.FromResult<IReadOnlyList<Guid>>([]);
        public Task AddAsync(User user, CancellationToken ct = default) => Task.CompletedTask;
        public Task UpdateLoginStateAsync(User user, CancellationToken ct = default) => Task.CompletedTask;
        public Task UpdateAsync(User user, CancellationToken ct = default) => Task.CompletedTask;
        public Task<bool> AnyWithRoleAsync(Guid roleId, CancellationToken ct = default) => Task.FromResult(false);
    }

    private sealed class EmptyInvoiceRepo : IInvoiceRepository
    {
        public Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct) => Task.FromResult<IReadOnlyList<UnallocatedReceipt>>([]);
        public Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct) => Task.CompletedTask;
        public Task<Invoice?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult<Invoice?>(null);
        public Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct) => Task.FromResult<IReadOnlyList<Invoice>>([]);
        public Task<IReadOnlyList<Invoice>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, Guid? patientId, CancellationToken ct) => Task.FromResult<IReadOnlyList<Invoice>>([]);
        public Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct) => Task.FromResult<IReadOnlyList<Invoice>>([]);
        public Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken ct) => Task.FromResult(false);
        public Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken ct) => Task.FromResult("HD-202612-0001");
        public Task AddAsync(Invoice invoice, CancellationToken ct) => Task.CompletedTask;
        public Task ReplaceAsync(Invoice invoice, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class PassthroughTxRunner : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);
    }

    private sealed class StubCurrentUser(Guid clinicId, Guid userId) : ICurrentUser
    {
        public Guid? UserId => userId;
        public Guid? ClinicId => clinicId;
        public string? Email => "staff@clinic.vn";
        public bool IsAuthenticated => true;
        public IReadOnlyList<string> Roles => ["Admin"];
        public IReadOnlyList<string> Permissions => ["inventory.read", "inventory.import", "expenses.read", "expenses.create", "expenses.update", "expenses.delete"];
        public bool HasPermission(string permission) => Permissions.Contains(permission);
    }

    private static StockDocumentsService BuildStockService(
        Guid clinicId,
        Guid actorId,
        DateTimeOffset nowUtc,
        InMemoryStockDocumentRepo docs,
        InMemorySupplierRepo suppliers,
        InMemoryItemRepo items,
        InMemoryBatchRepo batches,
        InMemoryTxLedgerRepo ledger,
        InMemoryExpenseRepo expenses)
    {
        var clock = new StubClock(nowUtc);
        var tx = new PassthroughTxRunner();
        var clinics = new InMemoryClinicRepo(new Clinic(clinicId, "Nha khoa A", "HN"));
        return new StockDocumentsService(
            docs, suppliers, items, batches, ledger, clinics,
            new ConsumeStockFefoHandler(batches, ledger, tx, clock),
            clock, tx, new FakePatientRepository(),
            new StubCurrentUser(clinicId, actorId),
            null!, null!, expenses);
    }

    [Fact]
    public async Task ManualExpense_CreateUpdateCancel_SyncsWithFinancialDashboardAndEnforcesValidation()
    {
        var clinicA = Guid.NewGuid();
        var clinicB = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var nowUtc = new DateTimeOffset(2026, 12, 18, 5, 0, 0, TimeSpan.Zero); // 12:00 +07:00
        var expensesRepo = new InMemoryExpenseRepo();
        var docsRepo = new InMemoryStockDocumentRepo();
        var usersRepo = new InMemoryUserRepo(new User(actorId, "ketoan@clinic.vn", "Nguyễn Kế Toán", "hash"));
        var tx = new PassthroughTxRunner();

        var createHandler = new CreateExpenseHandler(expensesRepo, new CreateExpenseValidator());
        var updateHandler = new UpdateExpenseHandler(expensesRepo, docsRepo, tx, new UpdateExpenseValidator());
        var cancelHandler = new CancelExpenseHandler(expensesRepo, new CancelExpenseValidator());
        var getHandler = new GetExpenseHandler(expensesRepo, usersRepo);
        var listHandler = new ListExpensesHandler(expensesRepo, usersRepo);
        var dashboardHandler = new GetFinancialDashboardHandler(
            new EmptyInvoiceRepo(), expensesRepo, new FakePatientRepository(), new StubClock(nowUtc), new FinancialDashboardValidator());

        // Validation catches Amount <= 0 and invalid payment method cleanly (not ArgumentException)
        var badAmount = await createHandler.Handle(
            new CreateExpenseCommand(clinicA, ExpenseCategory.Rent, 0m, nowUtc, "Invalid", null, actorId), CancellationToken.None);
        Assert.True(badAmount.IsFailure);

        var badMethod = await createHandler.Handle(
            new CreateExpenseCommand(clinicA, ExpenseCategory.Rent, 1_000_000m, nowUtc, "Invalid", null, actorId, PaymentMethod: "Crypto"), CancellationToken.None);
        Assert.True(badMethod.IsFailure);

        // Create two expenses in Clinic A and one in Clinic B
        var rentRes = await createHandler.Handle(
            new CreateExpenseCommand(clinicA, ExpenseCategory.Rent, 5_000_000m, nowUtc, "Thuê mặt bằng T12", "HD-MB-12", actorId, "Chủ nhà A", "Transfer", ExpensePaymentStatus.Paid),
            CancellationToken.None);
        var utilsRes = await createHandler.Handle(
            new CreateExpenseCommand(clinicA, ExpenseCategory.Utilities, 1_000_000m, nowUtc, "Tiền điện T12", null, actorId, "EVN", "Cash", ExpensePaymentStatus.Paid),
            CancellationToken.None);
        var otherClinicRes = await createHandler.Handle(
            new CreateExpenseCommand(clinicB, ExpenseCategory.Rent, 9_000_000m, nowUtc, "Clinic B rent", null, actorId),
            CancellationToken.None);

        Assert.True(rentRes.IsSuccess && utilsRes.IsSuccess && otherClinicRes.IsSuccess);

        // Cross-clinic isolation on Get / Update / Cancel
        var crossGet = await getHandler.Handle(new GetExpenseQuery(otherClinicRes.Value, clinicA), CancellationToken.None);
        Assert.Equal("expense.forbidden", crossGet.Error?.Code);
        var crossCancel = await cancelHandler.Handle(new CancelExpenseCommand(otherClinicRes.Value, clinicA), CancellationToken.None);
        Assert.Equal("expense.forbidden", crossCancel.Error?.Code);

        // Detail returns creator name and voucher number
        var detail = await getHandler.Handle(new GetExpenseQuery(rentRes.Value, clinicA), CancellationToken.None);
        Assert.True(detail.IsSuccess);
        Assert.Equal("Nguyễn Kế Toán", detail.Value!.CreatedByName);
        Assert.StartsWith("PC-202612-", detail.Value.VoucherNumber);
        Assert.Equal("Transfer", detail.Value.PaymentMethod);

        // Dashboard matches exact active paid expenses for Clinic A only
        var dash1 = await dashboardHandler.Handle(new GetFinancialDashboardQuery(clinicA, Preset: "thisMonth"), CancellationToken.None);
        Assert.True(dash1.IsSuccess);
        Assert.Equal(6_000_000m, dash1.Value!.TotalExpenses);
        Assert.Equal(2, dash1.Value.ActiveExpensesCount);
        Assert.Equal(6_000_000m, dash1.Value.ExpenseBreakdown.Sum(b => b.Amount));

        // Update Utilities amount 1M -> 2M and cancel Rent -> only Utilities (2M) remains in dashboard
        var upd = await updateHandler.Handle(
            new UpdateExpenseCommand(utilsRes.Value, clinicA, ExpenseCategory.Utilities, 2_000_000m, nowUtc, "Tiền điện điều chỉnh", null, "EVN", "Transfer", ExpensePaymentStatus.Paid),
            CancellationToken.None);
        Assert.True(upd.IsSuccess);

        var cancel = await cancelHandler.Handle(new CancelExpenseCommand(rentRes.Value, clinicA), CancellationToken.None);
        Assert.True(cancel.IsSuccess);

        var dash2 = await dashboardHandler.Handle(new GetFinancialDashboardQuery(clinicA, Preset: "thisMonth"), CancellationToken.None);
        Assert.Equal(2_000_000m, dash2.Value!.TotalExpenses);
        Assert.Equal(1, dash2.Value.ActiveExpensesCount);
        var slice = Assert.Single(dash2.Value.ExpenseBreakdown);
        Assert.Equal("Utilities", slice.Category);
        Assert.Equal(2_000_000m, slice.Amount);
        Assert.Equal(100m, slice.Percentage);

        // List filters by status and search
        var activeOnly = await listHandler.Handle(new ListExpensesQuery(clinicA, Status: ExpenseStatus.Active), CancellationToken.None);
        Assert.Single(activeOnly.Value!);
        var cancelledOnly = await listHandler.Handle(new ListExpensesQuery(clinicA, Status: ExpenseStatus.Cancelled), CancellationToken.None);
        Assert.Single(cancelledOnly.Value!);
    }

    [Fact]
    public async Task StockReceipt_MultiItem_Idempotent_PaidVsUnpaid_EditAndCancel_SyncsWithExpenseAndDashboard()
    {
        var clinicId = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var nowUtc = new DateTimeOffset(2026, 12, 18, 5, 0, 0, TimeSpan.Zero); // 2026-12-18 12:00 +07:00
        var today = new DateOnly(2026, 12, 18);

        var docs = new InMemoryStockDocumentRepo();
        var suppliers = new InMemorySupplierRepo();
        var items = new InMemoryItemRepo();
        var batches = new InMemoryBatchRepo();
        var ledger = new InMemoryTxLedgerRepo();
        var expenses = new InMemoryExpenseRepo();

        var supplier = new Supplier(Guid.NewGuid(), clinicId, "Công ty Vật tư Minh Tâm", "0901234567", null, null, null, true, nowUtc, nowUtc);
        suppliers.Items.Add(supplier);

        var item1 = InventoryItem.Create(clinicId, "VT01", "Composite 3M", "Vật liệu", "Tuýp", 5, null, nowUtc).Value!;
        var item2 = InventoryItem.Create(clinicId, "VT02", "Găng tay y tế", "Vật tư", "Hộp", 10, null, nowUtc).Value!;
        items.Items.AddRange([item1, item2]);

        var stockService = BuildStockService(clinicId, actorId, nowUtc, docs, suppliers, items, batches, ledger, expenses);
        var dashboardHandler = new GetFinancialDashboardHandler(
            new EmptyInvoiceRepo(), expenses, new FakePatientRepository(), new StubClock(nowUtc), new FinancialDashboardValidator());
        var updateExpenseHandler = new UpdateExpenseHandler(expenses, docs, new PassthroughTxRunner(), new UpdateExpenseValidator());

        // 1. Multi-item Stock Receipt (Unpaid = false) -> value = 3*200,000 + 10*50,000 = 1,100,000
        var requestId = Guid.NewGuid();
        var req = new StockReceiptRequest(
            requestId,
            supplier.Id,
            "LO-202612-A",
            "Nhập vật tư đợt 1",
            [
                new ReceiptLine(item1.Id, "LO-202612-A", today.AddMonths(6), 3, 200_000m),
                new ReceiptLine(item2.Id, "LO-202612-A", today.AddMonths(12), 10, 50_000m)
            ],
            PostingDate: today,
            Paid: false);

        var posted1 = await stockService.PostReceiptAsync(clinicId, actorId, req, CancellationToken.None);
        Assert.True(posted1.IsSuccess, posted1.Error?.Message);

        // 2. Re-submit identical request -> idempotent, NO duplicate expense created
        var postedRetry = await stockService.PostReceiptAsync(clinicId, actorId, req, CancellationToken.None);
        Assert.True(postedRetry.IsSuccess);
        Assert.Single(expenses.Items);

        var linkedExpense = expenses.Items[0];
        Assert.Equal(ExpenseCategory.Supplies, linkedExpense.Category);
        Assert.Equal(1_100_000m, linkedExpense.Amount);
        Assert.Equal(ExpensePaymentStatus.Unpaid, linkedExpense.PaymentStatus);
        Assert.Equal(ExpenseSourceType.StockReceipt, linkedExpense.SourceType);
        Assert.Equal(posted1.Value!.Id, linkedExpense.SourceId);
        Assert.Equal(supplier.Name, linkedExpense.Payee);

        // Unpaid stock receipt is tracked in Expenses, NOT counted as actual cash outflow in Dashboard yet!
        var dashUnpaid = await dashboardHandler.Handle(new GetFinancialDashboardQuery(clinicId, Preset: "thisMonth"), CancellationToken.None);
        Assert.Equal(0m, dashUnpaid.Value!.TotalExpenses);
        Assert.Empty(dashUnpaid.Value.ExpenseBreakdown);

        // Direct Amount edit on StockReceipt-linked expense is blocked to prevent drift
        var directAmountEdit = await updateExpenseHandler.Handle(
            new UpdateExpenseCommand(linkedExpense.Id, clinicId, ExpenseCategory.Supplies, 999_000m, linkedExpense.ExpenseDate, linkedExpense.Description, linkedExpense.Reference),
            CancellationToken.None);
        Assert.Equal("expense.source_managed_amount", directAmountEdit.Error?.Code);

        // 3. Edit Stock Receipt: change quantities/costs -> 4*250,000 + 10*60,000 = 1,600,000 AND mark Paid = true
        var line1 = posted1.Value.Lines[0];
        var line2 = posted1.Value.Lines[1];
        var edited = await stockService.UpdateReceiptAsync(
            clinicId, actorId, posted1.Value.Id,
            new UpdateStockReceiptRequest(
                supplier.Id,
                "LO-202612-A",
                "Điều chỉnh giá nhập",
                today,
                Paid: true,
                Lines:
                [
                    new UpdateReceiptLine(line1.BatchId, 4, 250_000m),
                    new UpdateReceiptLine(line2.BatchId, 10, 60_000m)
                ]),
            CancellationToken.None);
        Assert.True(edited.IsSuccess, edited.Error?.Message);

        // Still exactly 1 expense, updated to 1,600,000 & Paid, reflected ONCE in Dashboard
        Assert.Single(expenses.Items);
        Assert.Equal(1_600_000m, expenses.Items[0].Amount);
        Assert.Equal(ExpensePaymentStatus.Paid, expenses.Items[0].PaymentStatus);
        Assert.Equal(4, (await batches.GetByIdAsync(line1.BatchId, CancellationToken.None))!.QuantityOnHand);

        var dashPaid = await dashboardHandler.Handle(new GetFinancialDashboardQuery(clinicId, Preset: "thisMonth"), CancellationToken.None);
        Assert.Equal(1_600_000m, dashPaid.Value!.TotalExpenses);
        var suppliesSlice = Assert.Single(dashPaid.Value.ExpenseBreakdown);
        Assert.Equal("Supplies", suppliesSlice.Category);
        Assert.Equal(1_600_000m, suppliesSlice.Amount);

        // 4. Mark expense Unpaid from Expense Management -> syncs back to StockDocument.Paid = false
        var markUnpaid = await updateExpenseHandler.Handle(
            new UpdateExpenseCommand(linkedExpense.Id, clinicId, ExpenseCategory.Supplies, 1_600_000m, expenses.Items[0].ExpenseDate, expenses.Items[0].Description, expenses.Items[0].Reference, supplier.Name, "Transfer", ExpensePaymentStatus.Unpaid),
            CancellationToken.None);
        Assert.True(markUnpaid.IsSuccess, markUnpaid.Error?.Message);
        Assert.Equal(false, (await docs.GetAsync(posted1.Value.Id, CancellationToken.None))!.Paid);

        // 5. Cancel Stock Receipt -> reverses stock to 0 AND cancels linked Expense
        var cancelled = await stockService.CancelReceiptAsync(clinicId, actorId, posted1.Value.Id, "Nhập nhầm nhà cung cấp", CancellationToken.None);
        Assert.True(cancelled.IsSuccess, cancelled.Error?.Message);
        Assert.Equal(StockDocumentStatus.Cancelled, cancelled.Value!.Status);
        Assert.Equal(0, (await batches.GetByIdAsync(line1.BatchId, CancellationToken.None))!.QuantityOnHand);
        Assert.Equal(0, (await batches.GetByIdAsync(line2.BatchId, CancellationToken.None))!.QuantityOnHand);
        Assert.Equal(ExpenseStatus.Cancelled, expenses.Items[0].Status);

        var dashAfterCancel = await dashboardHandler.Handle(new GetFinancialDashboardQuery(clinicId, Preset: "thisMonth"), CancellationToken.None);
        Assert.Equal(0m, dashAfterCancel.Value!.TotalExpenses);
        Assert.Empty(dashAfterCancel.Value.ExpenseBreakdown);
    }

    [Fact]
    public async Task CancelStockReceipt_FailsWhenBatchAlreadyConsumed_AndKeepsExpenseIntact()
    {
        var clinicId = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var nowUtc = new DateTimeOffset(2026, 12, 18, 5, 0, 0, TimeSpan.Zero);
        var today = new DateOnly(2026, 12, 18);

        var docs = new InMemoryStockDocumentRepo();
        var suppliers = new InMemorySupplierRepo();
        var items = new InMemoryItemRepo();
        var batches = new InMemoryBatchRepo();
        var ledger = new InMemoryTxLedgerRepo();
        var expenses = new InMemoryExpenseRepo();

        var item = InventoryItem.Create(clinicId, "VT09", "Kim tiêm", "Vật tư", "Hộp", 1, null, nowUtc).Value!;
        items.Items.Add(item);

        var stockService = BuildStockService(clinicId, actorId, nowUtc, docs, suppliers, items, batches, ledger, expenses);
        var posted = await stockService.PostReceiptAsync(
            clinicId, actorId,
            new StockReceiptRequest(Guid.NewGuid(), null, "LO-INUSE", null,
                [new ReceiptLine(item.Id, "LO-INUSE", today.AddMonths(3), 5, 100_000m)], today, Paid: true),
            CancellationToken.None);
        Assert.True(posted.IsSuccess);

        // Simulate consuming 2 units from that batch
        var batch = (await batches.GetByIdAsync(posted.Value!.Lines[0].BatchId, CancellationToken.None))!;
        Assert.True(batch.Consume(2).IsSuccess);

        var cancelResult = await stockService.CancelReceiptAsync(clinicId, actorId, posted.Value.Id, "Thử hủy", CancellationToken.None);
        Assert.True(cancelResult.IsFailure);
        Assert.Equal("inventory.receipt_in_use", cancelResult.Error?.Code);
        Assert.Equal(ExpenseStatus.Active, expenses.Items[0].Status);
    }
}
