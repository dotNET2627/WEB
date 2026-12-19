using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.CreateInvoice;
using DentalManagement.Application.Patients;
using DentalManagement.Application.Reports.DoctorRevenue;
using DentalManagement.Application.Reports.FinancialDashboard;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Doctors;
using DentalManagement.Domain.Financial;
using DentalManagement.Domain.Patients;
using DentalManagement.Domain.Treatments;
using Xunit;

namespace DentalManagement.Application.Tests;

public class DoctorRevenueTests
{
    private sealed class FakeInvoiceRepo(IReadOnlyList<Invoice> invoices) : IInvoiceRepository
    {
        public Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<UnallocatedReceipt>>([]);
        public Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct) => Task.CompletedTask;
        public Task<Invoice?> GetByIdAsync(Guid id, CancellationToken cancellationToken) => Task.FromResult(invoices.FirstOrDefault(i => i.Id == id));
        public Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct) => Task.FromResult<IReadOnlyList<Invoice>>([]);
        public Task<IReadOnlyList<Invoice>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, Guid? patientId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Invoice>>(invoices.Where(i => i.ClinicId == clinicId).ToList());
        public Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Invoice>>(invoices.Where(i => i.ClinicId == clinicId).ToList());
        public Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken cancellationToken) => Task.FromResult(false);
        public Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken cancellationToken) => Task.FromResult("HD-001");
        public Task AddAsync(Invoice invoice, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task ReplaceAsync(Invoice invoice, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class FakeStepRepo(IReadOnlyList<TreatmentStep> steps) : ITreatmentStepRepository
    {
        public Task<TreatmentStep?> GetByIdAsync(Guid id, CancellationToken cancellationToken) => Task.FromResult(steps.FirstOrDefault(s => s.Id == id));
        public Task<IReadOnlyList<TreatmentStep>> GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken cancellationToken)
        {
            var set = ids.ToHashSet();
            return Task.FromResult<IReadOnlyList<TreatmentStep>>(steps.Where(s => s.ClinicId == clinicId && set.Contains(s.Id)).ToList());
        }
        public Task<IReadOnlyList<TreatmentStep>> GetByTreatmentPlanIdAsync(Guid clinicId, Guid treatmentPlanId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<TreatmentStep>>(steps.Where(s => s.ClinicId == clinicId && s.TreatmentPlanId == treatmentPlanId).ToList());
        public Task<IReadOnlyList<TreatmentStep>> GetCompletedByClinicAsync(Guid clinicId, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<TreatmentStep>>(steps.Where(s =>
                s.ClinicId == clinicId &&
                s.Status == TreatmentStepStatus.Completed &&
                s.CompletedAt >= from && s.CompletedAt <= to).ToList());
        public Task AddAsync(TreatmentStep step, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task UpdateAsync(TreatmentStep step, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task DeleteAsync(Guid id, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task UpdateOrderBatchAsync(IReadOnlyList<(Guid Id, int OrderIndex)> stepOrders, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class FakePlanRepo(IReadOnlyList<TreatmentPlan> plans) : ITreatmentPlanRepository
    {
        public Task<TreatmentPlan?> GetByIdAsync(Guid id, CancellationToken cancellationToken) => Task.FromResult(plans.FirstOrDefault(p => p.Id == id));
        public Task<IReadOnlyList<TreatmentPlan>> GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken cancellationToken)
        {
            var set = ids.ToHashSet();
            return Task.FromResult<IReadOnlyList<TreatmentPlan>>(plans.Where(p => p.ClinicId == clinicId && set.Contains(p.Id)).ToList());
        }
        public Task<IReadOnlyList<TreatmentPlan>> GetByPatientIdAsync(Guid clinicId, Guid patientId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<TreatmentPlan>>(plans.Where(p => p.ClinicId == clinicId && p.PatientId == patientId).ToList());
        public Task AddAsync(TreatmentPlan plan, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task ReplaceAsync(TreatmentPlan plan, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task<bool> DeleteWithStepsAsync(Guid clinicId, Guid patientId, Guid planId, CancellationToken cancellationToken) => Task.FromResult(true);
    }

    private sealed class FakeDoctorRepo(IReadOnlyList<Doctor> doctors, IReadOnlyDictionary<Guid, string> names)
        : IDoctorRepository, IPatientDoctorDirectory
    {
        public Task<Doctor?> GetByIdAsync(Guid id, CancellationToken cancellationToken) => Task.FromResult(doctors.FirstOrDefault(d => d.Id == id));
        public Task<IReadOnlyList<Doctor>> GetByIdsAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken) => Task.FromResult(doctors);
        public Task<IReadOnlyList<Doctor>> GetByClinicAsync(Guid clinicId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Doctor>>(doctors.Where(d => d.IsAssignedTo(clinicId)).ToList());
        public Task<Doctor?> GetByUserIdAsync(Guid userId, CancellationToken cancellationToken) => Task.FromResult<Doctor?>(null);
        public Task<Doctor?> GetByLicenseNumberAsync(string licenseNumber, CancellationToken cancellationToken) => Task.FromResult<Doctor?>(null);
        public Task<bool> LicenseNumberExistsAsync(string licenseNumber, Guid? excludeId, CancellationToken cancellationToken) => Task.FromResult(false);
        public Task<bool> UserIdExistsAsync(Guid userId, Guid? excludeId, CancellationToken cancellationToken) => Task.FromResult(false);
        public Task<PagedResult<Doctor>> GetPagedAsync(int page, int pageSize, Guid? clinicId, string? specialty, string? searchTerm, CancellationToken cancellationToken)
        {
            var filtered = doctors.Where(d => !clinicId.HasValue || d.IsAssignedTo(clinicId.Value)).ToList();
            return Task.FromResult(new PagedResult<Doctor>(filtered, filtered.Count, page, pageSize));
        }
        public Task AddAsync(Doctor doctor, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task ReplaceAsync(Doctor doctor, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task DeleteAsync(Guid id, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task<IReadOnlyDictionary<Guid, string>> GetNamesAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken ct) =>
            Task.FromResult(names);
    }

    private sealed class FakeExpenseRepo : IExpenseRepository
    {
        public Task<Expense?> GetByIdAsync(Guid id, CancellationToken cancellationToken) => Task.FromResult<Expense?>(null);
        public Task<Expense?> GetBySourceAsync(Guid clinicId, ExpenseSourceType sourceType, Guid sourceId, CancellationToken cancellationToken) => Task.FromResult<Expense?>(null);
        public Task<IReadOnlyList<Expense>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, ExpenseCategory? category, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Expense>>([]);
        public Task<string> GenerateNextVoucherNumberAsync(Guid clinicId, DateTimeOffset expenseDate, CancellationToken cancellationToken) => Task.FromResult("PC-202612-0001");
        public Task AddAsync(Expense expense, CancellationToken cancellationToken) => Task.CompletedTask;
        public Task ReplaceAsync(Expense expense, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private static TreatmentStep MakeStep(Guid id, Guid planId, Guid clinicId, Guid? doctorId, decimal cost, DateTimeOffset? completedAt)
    {
        return TreatmentStep.Rehydrate(
            id, planId, clinicId, "Step", null, doctorId, null, cost, 1,
            completedAt.HasValue ? TreatmentStepStatus.Completed : TreatmentStepStatus.InProgress,
            completedAt, completedAt, null, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
    }

    [Fact]
    public async Task Handler_SeparatesTreatmentFromCancelledInvoice_AndReconcilesWithPhase2()
    {
        var clinicA = Guid.NewGuid();
        var clinicB = Guid.NewGuid();
        var doc1Id = Guid.NewGuid();
        var doc2Id = Guid.NewGuid();
        var docOtherClinicId = Guid.NewGuid();
        var patientId = Guid.NewGuid();

        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero); // 10:00 +07:00
        var today = new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.FromHours(7));
        var prevDay = new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.FromHours(7));

        var doc1 = new Doctor(doc1Id, Guid.NewGuid(), "LIC-1", clinicA, 5, "Nha chu");
        var doc2 = new Doctor(doc2Id, Guid.NewGuid(), "LIC-2", clinicA, 3, "Phục hình");
        var docOther = new Doctor(docOtherClinicId, Guid.NewGuid(), "LIC-3", clinicB, 8, "Implant");

        var plan1Id = Guid.NewGuid();
        var plan1 = new TreatmentPlan(plan1Id, patientId, clinicA, "Plan 1", 0, today, doctorId: doc1Id);

        // Step 1: Completed today, doc1 (via plan fallback), 1,000,000
        var step1 = MakeStep(Guid.NewGuid(), plan1Id, clinicA, null, 1_000_000m, today);
        // Step 2: Completed today, doc2, 500,000 (linked invoice will be Cancelled, yet treatment must remain!)
        var step2 = MakeStep(Guid.NewGuid(), plan1Id, clinicA, doc2Id, 500_000m, today);
        // Step 3: InProgress (not Completed), must NOT be counted
        var step3 = MakeStep(Guid.NewGuid(), plan1Id, clinicA, doc1Id, 900_000m, null);
        // Step 4: Other clinic, must be isolated
        var step4 = MakeStep(Guid.NewGuid(), Guid.NewGuid(), clinicB, docOtherClinicId, 9_000_000m, today);

        // Invoice 1 (Valid, 2 lines: doc1 1,000,000 + doc2 500,000, paid 900,000 split via Receipt)
        var p1Id = Guid.NewGuid();
        var inv1 = Invoice.Rehydrate(
            Guid.NewGuid(), patientId, clinicA, "HD-1", null, InvoiceStatus.PartiallyPaid, 0, 0, null,
            today, today, today,
            [
                new InvoiceLine("Line 1", 1, 1_000_000m, TreatmentStepId: step1.Id),
                new InvoiceLine("Line 2", 1, 500_000m, TreatmentStepId: step2.Id, DoctorId: doc2Id)
            ],
            [
                new Payment(900_000m, "Cash", today, Id: p1Id, Receipt: new ReceiptDetail(
                    Guid.NewGuid(), Guid.NewGuid(), null,
                    [
                        new ReceiptAllocation(0, 600_000m, null, DoctorId: doc1Id),
                        new ReceiptAllocation(1, 300_000m, null, DoctorId: null) // missing DoctorId -> fallback to Line 1 (doc2Id)
                    ], null))
            ]);

        // Invoice 2 (Cancelled, has Payment 200k yesterday + Refund 50k today on doc2)
        var p2Id = Guid.NewGuid();
        var inv2 = Invoice.Rehydrate(
            Guid.NewGuid(), patientId, clinicA, "HD-2", null, InvoiceStatus.Cancelled, 0, 0, null,
            today, today, today,
            [new InvoiceLine("Cancelled line", 1, 500_000m, TreatmentStepId: step2.Id)],
            [
                new Payment(200_000m, "Cash", prevDay, Id: p2Id),
                new Payment(-50_000m, "Cash", today, Id: Guid.NewGuid(), RefundedPaymentId: p2Id)
            ]);

        // Invoice 3 (Legacy line with no DoctorId -> Unattributed)
        var inv3 = Invoice.Rehydrate(
            Guid.NewGuid(), patientId, clinicA, "HD-3", null, InvoiceStatus.Paid, 0, 0, null,
            today, today, today,
            [new InvoiceLine("Legacy", 1, 100_000m)],
            [new Payment(100_000m, "Cash", today, Id: Guid.NewGuid())]);

        // Invoice 4 (Clinic B -> isolated)
        var inv4 = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicB, "HD-B", null, InvoiceStatus.Paid, 0, 0, null,
            today, today, today,
            [new InvoiceLine("Clinic B", 1, 5_000_000m, DoctorId: docOtherClinicId)],
            [new Payment(5_000_000m, "Cash", today, Id: Guid.NewGuid())]);

        var invRepo = new FakeInvoiceRepo([inv1, inv2, inv3, inv4]);
        var stepRepo = new FakeStepRepo([step1, step2, step3, step4]);
        var planRepo = new FakePlanRepo([plan1]);
        var docRepo = new FakeDoctorRepo([doc1, doc2, docOther], new Dictionary<Guid, string>
        {
            [doc1Id] = "BS Một",
            [doc2Id] = "BS Hai",
            [docOtherClinicId] = "BS Clinic B"
        });

        var handler = new GetDoctorRevenueHandler(
            invRepo, stepRepo, planRepo, docRepo, docRepo, new StubClock(utcNow), new DoctorRevenueValidator());
        var result = await handler.Handle(new GetDoctorRevenueQuery(clinicA, Preset: "today"), CancellationToken.None);

        Assert.True(result.IsSuccess);
        var report = result.Value!;

        var d1 = report.Doctors.Single(d => d.DoctorId == doc1Id);
        var d2 = report.Doctors.Single(d => d.DoctorId == doc2Id);
        Assert.DoesNotContain(report.Doctors, d => d.DoctorId == docOtherClinicId);

        // Doc 1: step1 (1M), inv1 line 0 (1M), collected 600k
        Assert.Equal(1, d1.TreatmentCount);
        Assert.Equal(1_000_000m, d1.CompletedTreatmentValue);
        Assert.Equal(1_000_000m, d1.InvoicedAmount);
        Assert.Equal(600_000m, d1.CollectedAmount);
        Assert.Equal(0m, d1.RefundAmount);

        // Doc 2: step2 (500k even though inv2 cancelled), inv1 line 1 (500k), collected 300k - 50k refund = 250k
        Assert.Equal(1, d2.TreatmentCount);
        Assert.Equal(500_000m, d2.CompletedTreatmentValue);
        Assert.Equal(500_000m, d2.InvoicedAmount);
        Assert.Equal(250_000m, d2.CollectedAmount);
        Assert.Equal(50_000m, d2.RefundAmount);

        // Unattributed: inv3 (100k invoiced, 100k collected)
        Assert.Equal(100_000m, report.Summary.UnattributedInvoiced);
        Assert.Equal(100_000m, report.Summary.UnattributedCollected);

        // Reconcile 100% with Phase 2 FinancialDashboardHandler
        var dashHandler = new GetFinancialDashboardHandler(
            invRepo, new FakeExpenseRepo(), new FakePatientRepository(), new StubClock(utcNow), new FinancialDashboardValidator());
        var dashResult = await dashHandler.Handle(new GetFinancialDashboardQuery(clinicA, Preset: "today"), CancellationToken.None);
        Assert.True(dashResult.IsSuccess);
        Assert.Equal(dashResult.Value!.InvoicedRevenue, report.Summary.TotalInvoiced);
        Assert.Equal(dashResult.Value!.CollectedRevenue, report.Summary.TotalCollected);
    }

    [Fact]
    public async Task Handler_HandlesUnderAllocation_OverAllocation_InvalidInputs_AndMultipleReverseRefunds()
    {
        var clinicId = Guid.NewGuid();
        var doc1Id = Guid.NewGuid();
        var doc2Id = Guid.NewGuid();
        var invalidDocId = Guid.NewGuid();
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        var today = new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.FromHours(7));

        var doc1 = new Doctor(doc1Id, Guid.NewGuid(), "L1", clinicId);
        var doc2 = new Doctor(doc2Id, Guid.NewGuid(), "L2", clinicId);

        // 1. Under-allocation: Payment = 500k, Receipt allocates 300k to doc1 => 200k goes to Unattributed
        var invUnder = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-U", null, InvoiceStatus.PartiallyPaid, 0, 0, null,
            today, today, today,
            [new InvoiceLine("L1", 1, 1_000_000m, DoctorId: doc1Id)],
            [
                new Payment(500_000m, "Cash", today, Id: Guid.NewGuid(), Receipt: new ReceiptDetail(
                    Guid.NewGuid(), Guid.NewGuid(), null, [new ReceiptAllocation(0, 300_000m, null, DoctorId: doc1Id)], null))
            ]);

        // 2. Over-allocation / invalid LineIndex / non-positive / invalid DoctorId:
        // Payment = 400k, Receipt allocates 600k (over) + invalid LineIndex 99 => discarded, fallback to sequential InvoiceAllocation (Line 0 doc2Id takes 400k), +warning
        var invOver = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-O", null, InvoiceStatus.Paid, 0, 0, null,
            today, today, today,
            [new InvoiceLine("L1", 1, 400_000m, DoctorId: doc2Id)],
            [
                new Payment(400_000m, "Cash", today, Id: Guid.NewGuid(), Receipt: new ReceiptDetail(
                    Guid.NewGuid(), Guid.NewGuid(), null,
                    [
                        new ReceiptAllocation(0, 600_000m, null, DoctorId: invalidDocId),
                        new ReceiptAllocation(99, -10m, null, DoctorId: doc1Id)
                    ], null))
            ]);

        // 3. Multiple refunds on 1 multi-doctor payment (reverse order: Line 1 doc2Id refunded first, then Line 0 doc1Id)
        var multiPayId = Guid.NewGuid();
        var invMulti = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-M", null, InvoiceStatus.PartiallyPaid, 0, 0, null,
            today, today, today,
            [
                new InvoiceLine("D1", 1, 300_000m, DoctorId: doc1Id),
                new InvoiceLine("D2", 1, 200_000m, DoctorId: doc2Id)
            ],
            [
                new Payment(500_000m, "Cash", today, Id: multiPayId),
                new Payment(-150_000m, "Cash", today.AddMinutes(10), Id: Guid.NewGuid(), RefundedPaymentId: multiPayId),
                new Payment(-100_000m, "Cash", today.AddMinutes(20), Id: Guid.NewGuid(), RefundedPaymentId: multiPayId)
            ]);

        var docRepo = new FakeDoctorRepo([doc1, doc2], new Dictionary<Guid, string> { [doc1Id] = "BS 1", [doc2Id] = "BS 2" });
        var handler = new GetDoctorRevenueHandler(
            new FakeInvoiceRepo([invUnder, invOver, invMulti]),
            new FakeStepRepo([]),
            new FakePlanRepo([]),
            docRepo, docRepo, new StubClock(utcNow), new DoctorRevenueValidator());

        var result = await handler.Handle(new GetDoctorRevenueQuery(clinicId, Preset: "today"), CancellationToken.None);
        Assert.True(result.IsSuccess);
        var r = result.Value!;

        // doc1: +300k (invUnder) +300k (invMulti) - 50k (2nd refund spilled from Line 1 to Line 0) = 550k; Refund = 50k
        var d1 = r.Doctors.Single(d => d.DoctorId == doc1Id);
        Assert.Equal(550_000m, d1.CollectedAmount);
        Assert.Equal(50_000m, d1.RefundAmount);

        // doc2: +400k (invOver fallback) +200k (invMulti) - 200k (150k + 50k of 2nd refund on Line 1) = 400k; Refund = 200k
        var d2 = r.Doctors.Single(d => d.DoctorId == doc2Id);
        Assert.Equal(400_000m, d2.CollectedAmount);
        Assert.Equal(200_000m, d2.RefundAmount);

        // Unattributed: 200k from under-allocation
        Assert.Equal(200_000m, r.Summary.UnattributedCollected);
        Assert.True(r.Summary.DataIntegrityWarningsCount > 0);
    }

    [Fact]
    public async Task Handler_RespectsClinicOffsetBoundary_AcrossUtcMidnight()
    {
        var clinicId = Guid.NewGuid();
        var docId = Guid.NewGuid();
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero); // 2026-12-14 +07:00
        // 2026-12-13 18:00 UTC == 2026-12-14 01:00 +07:00 (belongs to 2026-12-14 in clinic timezone!)
        var lateUtc = new DateTimeOffset(2026, 12, 13, 18, 0, 0, TimeSpan.Zero);

        var doc = new Doctor(docId, Guid.NewGuid(), "L1", clinicId);
        var step = MakeStep(Guid.NewGuid(), Guid.NewGuid(), clinicId, docId, 250_000m, lateUtc);
        var inv = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-TZ", null, InvoiceStatus.Paid, 0, 0, null,
            lateUtc, lateUtc, lateUtc,
            [new InvoiceLine("TZ", 1, 250_000m, DoctorId: docId)],
            [new Payment(250_000m, "Cash", lateUtc, Id: Guid.NewGuid())]);

        var docRepo = new FakeDoctorRepo([doc], new Dictionary<Guid, string> { [docId] = "BS TZ" });
        var handler = new GetDoctorRevenueHandler(
            new FakeInvoiceRepo([inv]), new FakeStepRepo([step]), new FakePlanRepo([]),
            docRepo, docRepo, new StubClock(utcNow), new DoctorRevenueValidator());

        var result = await handler.Handle(new GetDoctorRevenueQuery(clinicId, Preset: "today"), CancellationToken.None);
        Assert.True(result.IsSuccess);
        Assert.Equal(1, result.Value!.Summary.TotalCompletedTreatments);
        Assert.Equal(250_000m, result.Value.Summary.TotalInvoiced);
        Assert.Equal(250_000m, result.Value.Summary.TotalCollected);
        var point = Assert.Single(result.Value.ChartData);
        Assert.Equal("2026-12-14", point.DateKey);
    }

    [Fact]
    public async Task Handler_RefundIndexMapping_MultiplePayments_RefillAfterRefund_ExceedsOriginal_AndUnderAllocation()
    {
        var clinicId = Guid.NewGuid();
        var doc1Id = Guid.NewGuid();
        var doc2Id = Guid.NewGuid();
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        var t0 = new DateTimeOffset(2026, 12, 14, 9, 0, 0, TimeSpan.FromHours(7));

        var doc1 = new Doctor(doc1Id, Guid.NewGuid(), "L1", clinicId);
        var doc2 = new Doctor(doc2Id, Guid.NewGuid(), "L2", clinicId);

        // Case A: Invoice with Line 0 (doc1, 300k) and Line 1 (doc2, 200k).
        // Pay1 = 300k (fills Line 0), Pay2 = 200k (fills Line 1),
        // Refund1 = -200k on Pay2 (empties Line 1, index 1),
        // Refund2 = -100k on Pay1 (reduces Line 0, index 0 from 300k -> 200k),
        // Pay3 = 150k (sequential fallback MUST refill Line 0 by 100k -> doc1, then Line 1 by 50k -> doc2!)
        var p1 = Guid.NewGuid();
        var p2 = Guid.NewGuid();
        var invA = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-IDX", null, InvoiceStatus.PartiallyPaid, 0, 0, null,
            t0, t0, t0,
            [
                new InvoiceLine("Line0", 1, 300_000m, DoctorId: doc1Id),
                new InvoiceLine("Line1", 1, 200_000m, DoctorId: doc2Id)
            ],
            [
                new Payment(300_000m, "Cash", t0, Id: p1),
                new Payment(200_000m, "Cash", t0.AddMinutes(5), Id: p2),
                new Payment(-200_000m, "Cash", t0.AddMinutes(10), Id: Guid.NewGuid(), RefundedPaymentId: p2),
                new Payment(-100_000m, "Cash", t0.AddMinutes(15), Id: Guid.NewGuid(), RefundedPaymentId: p1),
                new Payment(150_000m, "Cash", t0.AddMinutes(20), Id: Guid.NewGuid())
            ]);

        // Case B: Under-allocation (Pay = 500k, Receipt allocates 300k to doc1 => 200k Unattributed) + Refund 400k (300k from doc1, 100k from Unattributed)
        var pUnder = Guid.NewGuid();
        var invB = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-UR", null, InvoiceStatus.PartiallyPaid, 0, 0, null,
            t0, t0, t0,
            [new InvoiceLine("Line0", 1, 500_000m, DoctorId: doc1Id)],
            [
                new Payment(500_000m, "Cash", t0, Id: pUnder, Receipt: new ReceiptDetail(
                    Guid.NewGuid(), Guid.NewGuid(), null, [new ReceiptAllocation(0, 300_000m, null, DoctorId: doc1Id)], null)),
                new Payment(-400_000m, "Cash", t0.AddMinutes(30), Id: Guid.NewGuid(), RefundedPaymentId: pUnder)
            ]);

        // Case C: Refund exceeding original payment (Pay = 100k on doc2, Refund = -150k => 100k from doc2, 50k excess to Unattributed + warning)
        var pExceed = Guid.NewGuid();
        var invC = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-EX", null, InvoiceStatus.Unpaid, 0, 0, null,
            t0, t0, t0,
            [new InvoiceLine("Line0", 1, 100_000m, DoctorId: doc2Id)],
            [
                new Payment(100_000m, "Cash", t0, Id: pExceed),
                new Payment(-150_000m, "Cash", t0.AddMinutes(40), Id: Guid.NewGuid(), RefundedPaymentId: pExceed)
            ]);

        var docRepo = new FakeDoctorRepo([doc1, doc2], new Dictionary<Guid, string> { [doc1Id] = "BS 1", [doc2Id] = "BS 2" });
        var handler = new GetDoctorRevenueHandler(
            new FakeInvoiceRepo([invA, invB, invC]), new FakeStepRepo([]), new FakePlanRepo([]),
            docRepo, docRepo, new StubClock(utcNow), new DoctorRevenueValidator());

        var result = await handler.Handle(new GetDoctorRevenueQuery(clinicId, Preset: "today"), CancellationToken.None);
        Assert.True(result.IsSuccess);
        var r = result.Value!;

        // doc1: invA (300k - 100k + 100k = 300k, ref 100k) + invB (300k - 300k = 0k, ref 300k) => Collected 300k, Refund 400k
        var d1 = r.Doctors.Single(d => d.DoctorId == doc1Id);
        Assert.Equal(300_000m, d1.CollectedAmount);
        Assert.Equal(400_000m, d1.RefundAmount);

        // doc2: invA (200k - 200k + 50k = 50k, ref 200k) + invC (100k - 100k = 0k, ref 100k) => Collected 50k, Refund 300k
        var d2 = r.Doctors.Single(d => d.DoctorId == doc2Id);
        Assert.Equal(50_000m, d2.CollectedAmount);
        Assert.Equal(300_000m, d2.RefundAmount);

        // Unattributed: invB (+200k - 100k = +100k, ref 100k) + invC (-50k excess, ref 50k) => Collected 50k, Refund 150k
        Assert.Equal(50_000m, r.Summary.UnattributedCollected);
        Assert.Equal(150_000m, r.Summary.UnattributedRefunded);
        Assert.Equal(400_000m, r.Summary.TotalCollected); // 300k + 50k + 50k == exact sum of all payments (350k + 100k - 50k)
        Assert.True(r.Summary.DataIntegrityWarningsCount >= 1);
    }

    [Fact]
    public async Task Handler_TracksUnattributedCompletedTreatments_AndResolvesDateOnlyCustomRange()
    {
        var clinicId = Guid.NewGuid();
        var docId = Guid.NewGuid();
        var utcNow = new DateTimeOffset(2026, 12, 15, 3, 0, 0, TimeSpan.Zero);
        // 2026-12-13 17:00 UTC == 2026-12-14 00:00 +07:00 (exact clinic day start)
        var clinicDayStartUtc = new DateTimeOffset(2026, 12, 13, 17, 0, 0, TimeSpan.Zero);
        // 2026-12-13 16:59:59 UTC == 2026-12-13 23:59:59 +07:00 (previous clinic day, excluded!)
        var prevClinicDayEndUtc = clinicDayStartUtc.AddSeconds(-1);

        var doc = new Doctor(docId, Guid.NewGuid(), "L1", clinicId);
        var stepDoctor = MakeStep(Guid.NewGuid(), Guid.NewGuid(), clinicId, docId, 400_000m, clinicDayStartUtc);
        var stepUnattributed = MakeStep(Guid.NewGuid(), Guid.NewGuid(), clinicId, null, 250_000m, clinicDayStartUtc);
        var stepOutside = MakeStep(Guid.NewGuid(), Guid.NewGuid(), clinicId, null, 999_000m, prevClinicDayEndUtc);

        var docRepo = new FakeDoctorRepo([doc], new Dictionary<Guid, string> { [docId] = "BS 1" });
        var handler = new GetDoctorRevenueHandler(
            new FakeInvoiceRepo([]), new FakeStepRepo([stepDoctor, stepUnattributed, stepOutside]), new FakePlanRepo([]),
            docRepo, docRepo, new StubClock(utcNow), new DoctorRevenueValidator());

        var result = await handler.Handle(
            new GetDoctorRevenueQuery(clinicId, Preset: "custom", FromDate: new DateOnly(2026, 12, 14), ToDate: new DateOnly(2026, 12, 14)),
            CancellationToken.None);

        Assert.True(result.IsSuccess);
        var s = result.Value!.Summary;
        Assert.Equal(2, s.TotalCompletedTreatments);
        Assert.Equal(650_000m, s.TotalCompletedValue);
        Assert.Equal(1, s.UnattributedTreatmentCount);
        Assert.Equal(250_000m, s.UnattributedCompletedValue);
    }

    private sealed class PassThroughTx : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);
    }

    [Fact]
    public async Task CreateInvoiceHandler_ValidatesDoctorIdBelongsToClinic_AndAllowsNullDoctorId()
    {
        var clinicA = Guid.NewGuid();
        var clinicB = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        var docAId = Guid.NewGuid();
        var docBId = Guid.NewGuid();

        var patient = new Patient(patientId, "Patient A", PatientSource.Staff, PatientVerificationStatus.Verified, "BN-A");
        patient.AddClinic(clinicA, null, null, DateTimeOffset.UtcNow);
        var patientRepo = new FakePatientRepository();
        await patientRepo.AddAsync(patient, CancellationToken.None);

        var docA = new Doctor(docAId, Guid.NewGuid(), "LA", clinicA);
        var docB = new Doctor(docBId, Guid.NewGuid(), "LB", clinicB);
        var docRepo = new FakeDoctorRepo([docA, docB], new Dictionary<Guid, string>());

        var handler = new CreateInvoiceHandler(
            new FakeInvoiceRepo([]), patientRepo, null!, null!, null!, docRepo, new PassThroughTx(), new StubClock(DateTimeOffset.UtcNow));

        // 1. Legacy flow (DoctorId == null) still succeeds
        var legacyRes = await handler.Handle(new CreateInvoiceCommand(
            patientId, clinicA, null, null, 0, 0, [new InvoiceLineRequest("Khám", 1, 100_000m, null, null)]), CancellationToken.None);
        Assert.True(legacyRes.IsSuccess);

        // 2. Valid clinic doctor succeeds
        var validRes = await handler.Handle(new CreateInvoiceCommand(
            patientId, clinicA, null, null, 0, 0, [new InvoiceLineRequest("Trám", 1, 200_000m, null, null, docAId)]), CancellationToken.None);
        Assert.True(validRes.IsSuccess);

        // 3. Doctor from another clinic fails
        var otherClinicRes = await handler.Handle(new CreateInvoiceCommand(
            patientId, clinicA, null, null, 0, 0, [new InvoiceLineRequest("Trám", 1, 200_000m, null, null, docBId)]), CancellationToken.None);
        Assert.True(otherClinicRes.IsFailure);
        Assert.Equal("invoice.invalid_doctor", otherClinicRes.Error!.Code);

        // 4. Non-existent doctor fails
        var unknownRes = await handler.Handle(new CreateInvoiceCommand(
            patientId, clinicA, null, null, 0, 0, [new InvoiceLineRequest("Trám", 1, 200_000m, null, null, Guid.NewGuid())]), CancellationToken.None);
        Assert.True(unknownRes.IsFailure);
        Assert.Equal("invoice.invalid_doctor", unknownRes.Error!.Code);
    }

    [Fact]
    public async Task Handler_OrphanedRefundWithoutOriginalPayment_AttributesToUnattributed_AndIncrementsWarning()
    {
        var clinicId = Guid.NewGuid();
        var docId = Guid.NewGuid();
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        var today = new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.FromHours(7));

        var doc = new Doctor(docId, Guid.NewGuid(), "L1", clinicId);
        // Refund references a missing original payment ID (not present in invoice.Payments)
        var inv = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-ORPHAN", null, InvoiceStatus.Unpaid, 0, 0, null,
            today, today, today,
            [new InvoiceLine("Line0", 1, 300_000m, DoctorId: docId)],
            [new Payment(-120_000m, "Cash", today, Id: Guid.NewGuid(), RefundedPaymentId: Guid.NewGuid())]);

        var docRepo = new FakeDoctorRepo([doc], new Dictionary<Guid, string> { [docId] = "BS 1" });
        var handler = new GetDoctorRevenueHandler(
            new FakeInvoiceRepo([inv]), new FakeStepRepo([]), new FakePlanRepo([]),
            docRepo, docRepo, new StubClock(utcNow), new DoctorRevenueValidator());

        var result = await handler.Handle(new GetDoctorRevenueQuery(clinicId, Preset: "today"), CancellationToken.None);
        Assert.True(result.IsSuccess);

        var d1 = Assert.Single(result.Value!.Doctors);
        Assert.Equal(0m, d1.CollectedAmount);
        Assert.Equal(0m, d1.RefundAmount);
        Assert.Equal(-120_000m, result.Value.Summary.UnattributedCollected);
        Assert.Equal(120_000m, result.Value.Summary.UnattributedRefunded);
        Assert.Equal(1, result.Value.Summary.DataIntegrityWarningsCount);
    }

    [Fact]
    public async Task Handler_SupportsMoreThan1000Doctors_WithoutFallingBackToUnattributed()
    {
        var clinicId = Guid.NewGuid();
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        var today = new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.FromHours(7));

        var doctors = Enumerable.Range(0, 1005)
            .Select(i => new Doctor(Guid.NewGuid(), Guid.NewGuid(), $"LIC-{i:D4}", clinicId))
            .ToList();
        var doctor1005 = doctors[^1];
        var names = doctors.ToDictionary(d => d.Id, d => d.MedicalLicenseNumber);

        var inv = Invoice.Rehydrate(
            Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-1005", null, InvoiceStatus.Paid, 0, 0, null,
            today, today, today,
            [new InvoiceLine("Line", 1, 450_000m, DoctorId: doctor1005.Id)],
            [new Payment(450_000m, "Cash", today, Id: Guid.NewGuid())]);

        var docRepo = new FakeDoctorRepo(doctors, names);
        var handler = new GetDoctorRevenueHandler(
            new FakeInvoiceRepo([inv]), new FakeStepRepo([]), new FakePlanRepo([]),
            docRepo, docRepo, new StubClock(utcNow), new DoctorRevenueValidator());

        var result = await handler.Handle(new GetDoctorRevenueQuery(clinicId, Preset: "today"), CancellationToken.None);
        Assert.True(result.IsSuccess);
        Assert.Equal(1005, result.Value!.Doctors.Count);
        var d1005 = result.Value.Doctors.Single(d => d.DoctorId == doctor1005.Id);
        Assert.Equal(450_000m, d1005.InvoicedAmount);
        Assert.Equal(450_000m, d1005.CollectedAmount);
        Assert.Equal(0m, result.Value.Summary.UnattributedInvoiced);
        Assert.Equal(0m, result.Value.Summary.UnattributedCollected);
    }
}
