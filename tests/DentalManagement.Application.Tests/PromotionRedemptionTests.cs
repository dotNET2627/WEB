using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.CancelInvoice;
using DentalManagement.Application.Invoices.CreateInvoice;
using DentalManagement.Application.Promotions.Queries.ValidateDiscountPromo;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Application.Treatments.ApplyPromotion;
using DentalManagement.Application.Treatments.RemovePromotion;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Patients;
using DentalManagement.Domain.Promotions;
using DentalManagement.Domain.Treatments;
using Xunit;

namespace DentalManagement.Application.Tests;

public class PromotionRedemptionTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 19, 3, 0, 0, TimeSpan.Zero);
    private readonly FakeDiscountPromoRepository _promos = new();

    private static DiscountPromo Promo(string code, int usageLimit) =>
        new(Guid.NewGuid(), code, "Giảm 10%", DiscountType.Percentage, 10m,
            Now.AddDays(-1), Now.AddDays(10), usageLimit: usageLimit);

    [Fact]
    public async Task TreatmentPlan_AppliesPromoOnce_AllowsReapply_BlocksOtherPlan_AndReleasesOnRemove()
    {
        var promo = Promo("PLAN10", 1);
        await _promos.AddAsync(promo, CancellationToken.None);
        var clinic = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        var plan = new TreatmentPlan(Guid.NewGuid(), patientId, clinic, "Phác đồ A", 0, Now);
        var otherPlan = new TreatmentPlan(Guid.NewGuid(), patientId, clinic, "Phác đồ B", 0, Now);
        var plans = new LocalPlanRepo([plan, otherPlan]);
        var steps = new LocalStepRepo([
            new TreatmentStep(Guid.NewGuid(), plan.Id, clinic, "Trám răng", cost: 200000m),
            new TreatmentStep(Guid.NewGuid(), otherPlan.Id, clinic, "Trám răng", cost: 200000m)
        ]);
        var validate = new ValidateDiscountPromoQueryHandler(_promos, new StubClock(Now));
        var apply = new ApplyPromotionToTreatmentPlanHandler(plans, steps, validate, _promos, new PassThroughTx());
        var remove = new RemovePromotionFromTreatmentPlanHandler(plans, steps, _promos, new PassThroughTx());

        var first = await apply.Handle(new ApplyPromotionToTreatmentPlanCommand(plan.Id, "plan10"), CancellationToken.None);
        Assert.True(first.IsSuccess, first.Error?.Message);
        Assert.Equal(1, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);
        Assert.Equal("PLAN10", plan.PromotionCode);

        // Re-applying the same promo on the same plan must not consume another turn.
        var reapply = await apply.Handle(new ApplyPromotionToTreatmentPlanCommand(plan.Id, "PLAN10"), CancellationToken.None);
        Assert.True(reapply.IsSuccess, reapply.Error?.Message);
        Assert.Equal(1, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);

        var blocked = await apply.Handle(new ApplyPromotionToTreatmentPlanCommand(otherPlan.Id, "PLAN10"), CancellationToken.None);
        Assert.True(blocked.IsFailure);
        Assert.Contains("hết lượt", blocked.Error!.Message);
        Assert.Equal(1, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);

        var removed = await remove.Handle(new RemovePromotionFromTreatmentPlanCommand(plan.Id), CancellationToken.None);
        Assert.True(removed.IsSuccess, removed.Error?.Message);
        Assert.Null(plan.PromotionCode);
        Assert.Equal(0, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);

        var appliedToOther = await apply.Handle(new ApplyPromotionToTreatmentPlanCommand(otherPlan.Id, "PLAN10"), CancellationToken.None);
        Assert.True(appliedToOther.IsSuccess, appliedToOther.Error?.Message);
        Assert.Equal(1, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);
    }

    [Fact]
    public async Task Invoice_PromoLimit_CountsOnce_AndCancelReleasesUsage()
    {
        var promo = Promo("ONE10", 1);
        await _promos.AddAsync(promo, CancellationToken.None);
        var clinic = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        var patient = new Patient(patientId, "Patient A", PatientSource.Staff, PatientVerificationStatus.Verified, "BN-A");
        patient.AddClinic(clinic, null, null, Now);
        var patients = new FakePatientRepository();
        await patients.AddAsync(patient, CancellationToken.None);
        var invoices = new LocalInvoiceRepo();
        var create = new CreateInvoiceHandler(invoices, patients, null!, _promos, null!, null!,
            new PassThroughTx(), new StubClock(Now));
        var cancel = new CancelInvoiceHandler(invoices, _promos, new PassThroughTx());
        var command = new CreateInvoiceCommand(patientId, clinic, null, null, 0, 0,
            [new InvoiceLineRequest("Khám", 1, 200000m, null, null)], "ONE10");

        var created = await create.Handle(command, CancellationToken.None);
        Assert.True(created.IsSuccess, created.Error?.Message);
        var invoice = await invoices.GetByIdAsync(created.Value, CancellationToken.None);
        Assert.NotNull(invoice);
        Assert.Equal("ONE10", invoice!.AppliedPromoCode);
        Assert.Equal(20000m, invoice.DiscountValue);
        Assert.Equal(180000m, invoice.TotalAmount);
        Assert.Equal(1, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);

        var blocked = await create.Handle(command with { PatientId = patientId, AppointmentId = null }, CancellationToken.None);
        Assert.True(blocked.IsFailure);
        Assert.Equal("promo.usage_exceeded", blocked.Error!.Code);

        var cancelled = await cancel.Handle(new CancelInvoiceCommand(clinic, invoice.Id), CancellationToken.None);
        Assert.True(cancelled.IsSuccess, cancelled.Error?.Message);
        Assert.Equal(0, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);

        var again = await create.Handle(command, CancellationToken.None);
        Assert.True(again.IsSuccess, again.Error?.Message);
        Assert.Equal(1, (await _promos.GetByIdAsync(promo.Id, CancellationToken.None))!.UsedCount);
    }

    private sealed class PassThroughTx : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken cancellationToken) => action(cancellationToken);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken cancellationToken) => action(cancellationToken);
    }

    private sealed class LocalPlanRepo(IEnumerable<TreatmentPlan> plans) : ITreatmentPlanRepository
    {
        private readonly List<TreatmentPlan> _plans = [.. plans];
        public Task<TreatmentPlan?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(_plans.FirstOrDefault(p => p.Id == id));
        public Task<IReadOnlyList<TreatmentPlan>> GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<TreatmentPlan>>(_plans.Where(p => p.ClinicId == clinicId && ids.Contains(p.Id)).ToList());
        public Task<IReadOnlyList<TreatmentPlan>> GetByPatientIdAsync(Guid clinicId, Guid patientId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<TreatmentPlan>>(_plans.Where(p => p.ClinicId == clinicId && p.PatientId == patientId).ToList());
        public Task AddAsync(TreatmentPlan plan, CancellationToken ct) { _plans.Add(plan); return Task.CompletedTask; }
        public Task ReplaceAsync(TreatmentPlan plan, CancellationToken ct) => Task.CompletedTask;
        public Task<bool> DeleteWithStepsAsync(Guid clinicId, Guid patientId, Guid planId, CancellationToken ct) =>
            Task.FromResult(_plans.RemoveAll(p => p.Id == planId) > 0);
    }

    private sealed class LocalStepRepo(IEnumerable<TreatmentStep> steps) : ITreatmentStepRepository
    {
        private readonly List<TreatmentStep> _steps = [.. steps];
        public Task<TreatmentStep?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(_steps.FirstOrDefault(s => s.Id == id));
        public Task<IReadOnlyList<TreatmentStep>> GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<TreatmentStep>>(_steps.Where(s => s.ClinicId == clinicId && ids.Contains(s.Id)).ToList());
        public Task<IReadOnlyList<TreatmentStep>> GetByTreatmentPlanIdAsync(Guid clinicId, Guid treatmentPlanId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<TreatmentStep>>(_steps.Where(s => s.ClinicId == clinicId && s.TreatmentPlanId == treatmentPlanId).ToList());
        public Task<IReadOnlyList<TreatmentStep>> GetCompletedByClinicAsync(Guid clinicId, DateTimeOffset from, DateTimeOffset to, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<TreatmentStep>>([]);
        public Task AddAsync(TreatmentStep step, CancellationToken ct) { _steps.Add(step); return Task.CompletedTask; }
        public Task UpdateAsync(TreatmentStep step, CancellationToken ct) => Task.CompletedTask;
        public Task DeleteAsync(Guid id, CancellationToken ct) => Task.CompletedTask;
        public Task UpdateOrderBatchAsync(IReadOnlyList<(Guid Id, int OrderIndex)> stepOrders, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class LocalInvoiceRepo : IInvoiceRepository
    {
        private readonly List<Invoice> _invoices = [];
        public Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<UnallocatedReceipt>>([]);
        public Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct) => Task.CompletedTask;
        public Task<Invoice?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(_invoices.FirstOrDefault(i => i.Id == id));
        public Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Invoice>>([]);
        public Task<IReadOnlyList<Invoice>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, Guid? patientId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Invoice>>(_invoices.ToList());
        public Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Invoice>>(_invoices.ToList());
        public Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken ct) => Task.FromResult(false);
        public Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken ct) => Task.FromResult($"HD-{_invoices.Count + 1}");
        public Task AddAsync(Invoice invoice, CancellationToken ct) { _invoices.Add(invoice); return Task.CompletedTask; }
        public Task ReplaceAsync(Invoice invoice, CancellationToken ct)
        {
            var index = _invoices.FindIndex(i => i.Id == invoice.Id);
            if (index >= 0) _invoices[index] = invoice;
            return Task.CompletedTask;
        }
    }
}
