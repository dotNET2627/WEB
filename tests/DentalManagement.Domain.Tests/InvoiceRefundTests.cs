using DentalManagement.Domain.Billing;
using Xunit;

namespace DentalManagement.Domain.Tests;

public sealed class InvoiceRefundTests
{
    [Fact]
    public void LegacyReceiptIdsAreStableAcrossLoadsAndCanBeRefunded()
    {
        var now = DateTimeOffset.UtcNow;
        var id = Guid.NewGuid();
        var ids = new[] { Guid.NewGuid(), Guid.NewGuid() };
        Invoice Load() => Invoice.Rehydrate(id, ids[0], ids[1], "LEGACY", null, InvoiceStatus.Paid,
            0, 0, null, now, now, now, [new InvoiceLine("Treatment", 1, 100)],
            [new Payment(60, "Cash", now), new Payment(40, "Card", now)]);

        var before = Load();
        var invoice = Load();
        var paymentId = Assert.IsType<Guid>(before.Payments[0].Id);
        Assert.Equal(paymentId, invoice.Payments[0].Id);
        Assert.NotEqual(invoice.Payments[0].Id, invoice.Payments[1].Id);

        var result = invoice.RecordRefund(Guid.NewGuid(), paymentId, 60, "Cash returned", null, Guid.NewGuid(), now);
        Assert.True(result.IsSuccess);
        Assert.Equal(40m, invoice.PaidAmount);
        Assert.Equal(60m, invoice.OutstandingAmount);
        Assert.Equal(InvoiceStatus.PartiallyPaid, invoice.Status);
    }

    [Fact]
    public void FullRefundRestoresPayableBalanceWithoutChangingTheReceipt()
    {
        var invoice = new Invoice(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "PAY-1");
        var now = DateTimeOffset.UtcNow;
        Assert.True(invoice.AddLine(new("Treatment", 1, 100)).IsSuccess);
        Assert.True(invoice.RegisterPayment(new(100, "Transfer", now)).IsSuccess);
        var payment = Assert.Single(invoice.Payments);
        var refund = invoice.RecordRefund(Guid.NewGuid(), payment.Id!.Value, 100, "Duplicate payment", "BANK-RETURN", Guid.NewGuid(), now);

        Assert.True(refund.IsSuccess);
        Assert.Equal(InvoiceStatus.Unpaid, invoice.Status);
        Assert.Equal(100m, invoice.OutstandingAmount);
        Assert.Equal(payment, invoice.Payments[0]);
        Assert.Equal(-100m, invoice.Payments[1].Amount);
        Assert.True(invoice.RegisterPayment(new(100, "Cash", now)).IsSuccess);
        Assert.Equal(InvoiceStatus.Paid, invoice.Status);
    }
}
