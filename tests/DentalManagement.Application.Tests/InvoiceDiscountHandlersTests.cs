using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Invoices.UpdateInvoiceDiscount;
using DentalManagement.Application.Promotions.Queries.GetAvailablePromotions;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Promotions;
using Xunit;

namespace DentalManagement.Application.Tests;

public class InvoiceDiscountHandlersTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 19, 3, 0, 0, TimeSpan.Zero);
    private readonly FakeDiscountPromoRepository _promos = new();

    private static Invoice CreateInvoice(Guid clinicId, Guid patientId, decimal unitPrice = 1_000_000m)
    {
        var invoice = new Invoice(Guid.NewGuid(), patientId, clinicId, "INV-100");
        invoice.AddLine(new InvoiceLine("Cạo vôi răng", 1, unitPrice));
        return invoice;
    }

    [Fact]
    public async Task UpdateInvoiceDiscount_ShouldSwitchPromoAndReleaseOldUsage()
    {
        var clinicId = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        var invoice = CreateInvoice(clinicId, patientId);
        var invoices = new LocalInvoiceRepo([invoice]);
        var promoA = new DiscountPromo(Guid.NewGuid(), "CODEA", "Giảm 10%", DiscountType.Percentage, 10m,
            Now.AddDays(-1), Now.AddDays(5), usageLimit: 1);
        var promoB = new DiscountPromo(Guid.NewGuid(), "CODEB", "Giảm 200k", DiscountType.FixedAmount, 200_000m,
            Now.AddDays(-1), Now.AddDays(5), usageLimit: 5, perPatientUsageLimit: 1);
        await _promos.AddAsync(promoA, CancellationToken.None);
        await _promos.AddAsync(promoB, CancellationToken.None);

        var handler = new UpdateInvoiceDiscountHandler(invoices, _promos, null!, new PassThroughTx(), new StubClock(Now));

        var first = await handler.Handle(new UpdateInvoiceDiscountCommand(clinicId, invoice.Id, PromoCode: "CODEA"), CancellationToken.None);
        Assert.True(first.IsSuccess, first.Error?.Message);
        Assert.Equal("CODEA", invoice.AppliedPromoCode);
        Assert.Equal(100_000m, invoice.DiscountValue);
        Assert.Equal(1, promoA.UsedCount);

        var second = await handler.Handle(new UpdateInvoiceDiscountCommand(clinicId, invoice.Id, PromoCode: "CODEB"), CancellationToken.None);
        Assert.True(second.IsSuccess, second.Error?.Message);
        Assert.Equal("CODEB", invoice.AppliedPromoCode);
        Assert.Equal(200_000m, invoice.DiscountValue);
        Assert.Equal(0, promoA.UsedCount);
        Assert.Equal(1, promoB.UsedCount);
        Assert.Equal(1, await _promos.GetPatientUsageCountAsync(promoB.Id, patientId, CancellationToken.None));

        var cleared = await handler.Handle(new UpdateInvoiceDiscountCommand(clinicId, invoice.Id), CancellationToken.None);
        Assert.True(cleared.IsSuccess, cleared.Error?.Message);
        Assert.Null(invoice.AppliedPromoCode);
        Assert.Equal(0m, invoice.DiscountValue);
        Assert.Equal(0, promoB.UsedCount);
    }

    [Fact]
    public async Task UpdateInvoiceDiscount_ShouldSupportManualPercentAndRejectWhenPaid()
    {
        var clinicId = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        var invoice = CreateInvoice(clinicId, patientId);
        var invoices = new LocalInvoiceRepo([invoice]);
        var handler = new UpdateInvoiceDiscountHandler(invoices, _promos, null!, new PassThroughTx(), new StubClock(Now));

        var manual = await handler.Handle(new UpdateInvoiceDiscountCommand(clinicId, invoice.Id, DiscountPercent: 15m), CancellationToken.None);
        Assert.True(manual.IsSuccess, manual.Error?.Message);
        Assert.Equal(150_000m, invoice.DiscountValue);
        Assert.Equal(850_000m, invoice.TotalAmount);

        invoice.RegisterPayment(new Payment(100_000m, "Cash", Now));
        var blocked = await handler.Handle(new UpdateInvoiceDiscountCommand(clinicId, invoice.Id, DiscountAmount: 50_000m), CancellationToken.None);
        Assert.True(blocked.IsFailure);
        Assert.Equal("invoice.already_has_payments", blocked.Error!.Code);
    }

    [Fact]
    public async Task GetAvailablePromotions_ShouldReturnEligibleFirstAndFlagPerPatientLimit()
    {
        var patientId = Guid.NewGuid();
        var eligible = new DiscountPromo(Guid.NewGuid(), "BIG20", "Giảm 20%", DiscountType.Percentage, 20m,
            Now.AddDays(-1), Now.AddDays(10), usageLimit: 10);
        var minNotMet = new DiscountPromo(Guid.NewGuid(), "MIN5M", "Đơn 5 triệu", DiscountType.FixedAmount, 500_000m,
            Now.AddDays(-1), Now.AddDays(10), minOrderAmount: 5_000_000m);
        var usedByPatient = new DiscountPromo(Guid.NewGuid(), "ONCE", "Mỗi người 1 lần", DiscountType.FixedAmount, 150_000m,
            Now.AddDays(-1), Now.AddDays(10), perPatientUsageLimit: 1);
        var expired = new DiscountPromo(Guid.NewGuid(), "OLD", "Hết hạn", DiscountType.FixedAmount, 50_000m,
            Now.AddDays(-10), Now.AddDays(-1));

        await _promos.AddAsync(eligible, CancellationToken.None);
        await _promos.AddAsync(minNotMet, CancellationToken.None);
        await _promos.AddAsync(usedByPatient, CancellationToken.None);
        await _promos.AddAsync(expired, CancellationToken.None);
        await _promos.RedeemAsync(usedByPatient, "Invoice", Guid.NewGuid(), 150_000m, CancellationToken.None, patientId);

        var handler = new GetAvailablePromotionsQueryHandler(_promos, new StubClock(Now));
        var result = await handler.Handle(new GetAvailablePromotionsQuery(patientId, OrderAmount: 1_000_000m), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(3, result.Value!.Count); // expired excluded

        Assert.Equal("BIG20", result.Value[0].Promo.Code);
        Assert.True(result.Value[0].IsEligible);
        Assert.Equal(200_000m, result.Value[0].EstimatedDiscountAmount);
        Assert.Equal(10, result.Value[0].RemainingUsage);

        var minItem = result.Value.Single(x => x.Promo.Code == "MIN5M");
        Assert.False(minItem.IsEligible);
        Assert.NotNull(minItem.IneligibleReason);

        var onceItem = result.Value.Single(x => x.Promo.Code == "ONCE");
        Assert.False(onceItem.IsEligible);
        Assert.Equal(0, onceItem.PatientRemainingUsage);
    }

    private sealed class StubClock(DateTimeOffset utcNow) : IClock
    {
        public DateTimeOffset UtcNow => utcNow;
    }

    private sealed class PassThroughTx : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken cancellationToken) => action(cancellationToken);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken cancellationToken) => action(cancellationToken);
    }

    private sealed class LocalInvoiceRepo(IEnumerable<Invoice> invoices) : IInvoiceRepository
    {
        private readonly List<Invoice> _invoices = [.. invoices];
        public Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<UnallocatedReceipt>>([]);
        public Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct) => Task.CompletedTask;
        public Task<Invoice?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(_invoices.FirstOrDefault(i => i.Id == id));
        public Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Invoice>>([]);
        public Task<IReadOnlyList<Invoice>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, Guid? patientId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Invoice>>(_invoices.Where(i => i.ClinicId == clinicId && (!patientId.HasValue || i.PatientId == patientId.Value)).ToList());
        public Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Invoice>>(_invoices.Where(i => i.ClinicId == clinicId).ToList());
        public Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken ct) =>
            Task.FromResult(_invoices.Any(i => i.ClinicId == clinicId && i.InvoiceNumber == invoiceNumber));
        public Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken ct) => Task.FromResult($"INV-{_invoices.Count + 1}");
        public Task AddAsync(Invoice invoice, CancellationToken ct) { _invoices.Add(invoice); return Task.CompletedTask; }
        public Task ReplaceAsync(Invoice invoice, CancellationToken ct) => Task.CompletedTask;
    }
}
