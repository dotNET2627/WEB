using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Reports.FinancialDashboard;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Financial;
using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Application.Tests;

public class FinancialDashboardTests
{
    private sealed class FakeInvoiceRepository(IReadOnlyList<Invoice> invoices) : IInvoiceRepository
    {
        public Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<UnallocatedReceipt>>([]);

        public Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct) =>
            Task.CompletedTask;

        public Task<Invoice?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(invoices.FirstOrDefault(i => i.Id == id));

        public Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Invoice>>([]);

        public Task<IReadOnlyList<Invoice>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, Guid? patientId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Invoice>>(invoices.Where(i => i.ClinicId == clinicId).ToList());

        public Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Invoice>>(invoices.Where(i => i.ClinicId == clinicId).ToList());

        public Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken cancellationToken) =>
            Task.FromResult(false);

        public Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken cancellationToken) =>
            Task.FromResult("HD-202612-0001");

        public Task AddAsync(Invoice invoice, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task ReplaceAsync(Invoice invoice, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class FakeExpenseRepository(IReadOnlyList<Expense> expenses) : IExpenseRepository
    {
        public Task<Expense?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(expenses.FirstOrDefault(e => e.Id == id));

        public Task<IReadOnlyList<Expense>> GetByClinicAsync(
            Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, ExpenseCategory? category, CancellationToken cancellationToken)
        {
            var result = expenses.Where(e =>
                e.ClinicId == clinicId &&
                (!from.HasValue || e.ExpenseDate >= from.Value) &&
                (!to.HasValue || e.ExpenseDate <= to.Value) &&
                (!category.HasValue || e.Category == category.Value)).ToList();
            return Task.FromResult<IReadOnlyList<Expense>>(result);
        }

        public Task AddAsync(Expense expense, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task ReplaceAsync(Expense expense, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    [Theory]
    [InlineData("today")]
    [InlineData("last7days")]
    [InlineData("thisMonth")]
    [InlineData("lastMonth")]
    [InlineData("thisYear")]
    public void Validator_AcceptsValidPresets(string preset)
    {
        var validator = new FinancialDashboardValidator();
        var result = validator.Validate(new GetFinancialDashboardQuery(Guid.NewGuid(), Preset: preset));
        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validator_RejectsInvalidInputs()
    {
        var validator = new FinancialDashboardValidator();

        Assert.False(validator.Validate(new GetFinancialDashboardQuery(Guid.Empty)).IsValid);
        Assert.False(validator.Validate(new GetFinancialDashboardQuery(Guid.NewGuid(), Preset: "invalid")).IsValid);
        Assert.False(validator.Validate(new GetFinancialDashboardQuery(Guid.NewGuid(), Preset: "custom")).IsValid);

        var now = DateTimeOffset.UtcNow;
        Assert.False(validator.Validate(new GetFinancialDashboardQuery(
            Guid.NewGuid(), From: now, To: now.AddDays(-1), Preset: "custom")).IsValid);
    }

    [Fact]
    public async Task Handler_ComputesMetrics_ExcludesCancelled_HandlesRefunds_AndIsolatesClinic()
    {
        var clinicA = Guid.NewGuid();
        var clinicB = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        // 2026-12-14 10:00 +07:00 => 2026-12-14 03:00 UTC
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        var todayLocal = new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.FromHours(7));
        var prevPeriodLocal = new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.FromHours(7));

        // Invoice 1 (Clinic A, issued today, 1,000,000, paid 600,000, refunded 200,000 => net collected 400,000, debt 600,000)
        var inv1Id = Guid.NewGuid();
        var p1Id = Guid.NewGuid();
        var inv1 = Invoice.Rehydrate(
            inv1Id, patientId, clinicA, "HD-001", null, InvoiceStatus.PartiallyPaid, 0, 0, null,
            todayLocal, todayLocal, todayLocal,
            [new InvoiceLine("Trám răng", 1, 1_000_000m)],
            [
                new Payment(600_000m, "Cash", todayLocal, Id: p1Id),
                new Payment(-200_000m, "Cash", todayLocal.AddHours(1), Id: Guid.NewGuid(), RefundedPaymentId: p1Id)
            ]);

        // Invoice 2 (Clinic A, Cancelled, should not count in InvoicedRevenue or OutstandingDebt)
        var inv2 = Invoice.Rehydrate(
            Guid.NewGuid(), patientId, clinicA, "HD-002", null, InvoiceStatus.Cancelled, 0, 0, null,
            todayLocal, todayLocal, todayLocal,
            [new InvoiceLine("Nhổ răng", 1, 500_000m)],
            []);

        // Invoice 3 (Clinic A, issued in previous period, still has 300,000 debt, paid 200,000 yesterday)
        var inv3 = Invoice.Rehydrate(
            Guid.NewGuid(), patientId, clinicA, "HD-003", null, InvoiceStatus.PartiallyPaid, 0, 0, null,
            prevPeriodLocal, prevPeriodLocal, prevPeriodLocal,
            [new InvoiceLine("Cạo vôi", 1, 500_000m)],
            [new Payment(200_000m, "Transfer", prevPeriodLocal, Id: Guid.NewGuid())]);

        // Invoice 4 (Clinic B, must be ignored)
        var inv4 = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicB, "HD-999", null, InvoiceStatus.Paid, 0, 0, null,
            todayLocal, todayLocal, todayLocal,
            [new InvoiceLine("Implant", 1, 10_000_000m)],
            [new Payment(10_000_000m, "Cash", todayLocal, Id: Guid.NewGuid())]);

        // Expenses
        var expActiveToday = new Expense(Guid.NewGuid(), clinicA, ExpenseCategory.Supplies, 150_000m, todayLocal, "Vật tư");
        var expCancelledToday = new Expense(Guid.NewGuid(), clinicA, ExpenseCategory.Rent, 5_000_000m, todayLocal, "Hủy");
        expCancelledToday.Cancel();
        var expActivePrev = new Expense(Guid.NewGuid(), clinicA, ExpenseCategory.Utilities, 100_000m, prevPeriodLocal, "Điện");
        var expOtherClinic = new Expense(Guid.NewGuid(), clinicB, ExpenseCategory.Salaries, 9_000_000m, todayLocal, "Lương");

        var patient = new Patient(patientId, "Nguyễn Văn A", PatientSource.Staff, PatientVerificationStatus.Verified, "BN001");
        patient.AddClinic(clinicA, null, null, todayLocal);
        var patientRepo = new FakePatientRepository();
        await patientRepo.AddAsync(patient, CancellationToken.None);

        var handler = new GetFinancialDashboardHandler(
            new FakeInvoiceRepository([inv1, inv2, inv3, inv4]),
            new FakeExpenseRepository([expActiveToday, expCancelledToday, expActivePrev, expOtherClinic]),
            patientRepo,
            new StubClock(utcNow),
            new FinancialDashboardValidator());

        var result = await handler.Handle(new GetFinancialDashboardQuery(clinicA, Preset: "today"), CancellationToken.None);

        Assert.True(result.IsSuccess);
        var dto = result.Value!;
        Assert.Equal(1_000_000m, dto.InvoicedRevenue);
        Assert.Equal(400_000m, dto.CollectedRevenue);
        Assert.Equal(150_000m, dto.TotalExpenses);
        Assert.Equal(250_000m, dto.NetCashFlow);
        Assert.Equal(900_000m, dto.OutstandingDebt); // 600,000 from inv1 + 300,000 from inv3
        Assert.Equal(2, dto.TotalTransactionsCount); // payment + refund
        Assert.Equal(1, dto.InvoicesCount);
        Assert.Equal(1, dto.ActiveExpensesCount);

        // Comparison vs yesterday (collected: 200k -> 400k = +100%; expenses: 100k -> 150k = +50%; net: 100k -> 250k = +150%)
        Assert.Equal(100.0m, dto.CollectedRevenueChangePercent);
        Assert.Equal(50.0m, dto.TotalExpensesChangePercent);
        Assert.Equal(150.0m, dto.NetCashFlowChangePercent);

        var category = Assert.Single(dto.ExpenseBreakdown);
        Assert.Equal("Supplies", category.Category);
        Assert.Equal(150_000m, category.Amount);
        Assert.Equal(100.0m, category.Percentage);

        var point = Assert.Single(dto.ChartData);
        Assert.Equal("2026-12-14", point.DateKey);
        Assert.Equal(400_000m, point.Revenue);
        Assert.Equal(150_000m, point.Expenses);
        Assert.Equal(250_000m, point.NetCashFlow);
    }

    [Fact]
    public async Task Handler_BucketsIntoLocalClinicDate_AcrossUtcMidnight()
    {
        var clinicId = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        // 2026-12-14 10:00 +07:00
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        // 2026-12-13 20:00 UTC = 2026-12-14 03:00 +07:00 (still 2026-12-14 in clinic timezone!)
        var lateUtcPayment = new DateTimeOffset(2026, 12, 13, 20, 0, 0, TimeSpan.Zero);

        var inv = Invoice.Rehydrate(
            Guid.NewGuid(), patientId, clinicId, "HD-UTC", null, InvoiceStatus.Paid, 0, 0, null,
            lateUtcPayment, lateUtcPayment, lateUtcPayment,
            [new InvoiceLine("Khám", 1, 200_000m)],
            [new Payment(200_000m, "Cash", lateUtcPayment, Id: Guid.NewGuid())]);

        var handler = new GetFinancialDashboardHandler(
            new FakeInvoiceRepository([inv]),
            new FakeExpenseRepository([]),
            new FakePatientRepository(),
            new StubClock(utcNow),
            new FinancialDashboardValidator());

        var result = await handler.Handle(new GetFinancialDashboardQuery(clinicId, Preset: "today"), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(200_000m, result.Value!.CollectedRevenue);
        var point = Assert.Single(result.Value.ChartData);
        Assert.Equal("2026-12-14", point.DateKey);
        Assert.Equal(200_000m, point.Revenue);
    }
}
