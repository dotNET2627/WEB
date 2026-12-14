using DentalManagement.Application.Invoices;
using DentalManagement.Domain.Billing;
using Xunit;

namespace DentalManagement.Application.Tests;

public class InvoiceAllocationTests
{
    [Fact]
    public void DiscountIsRoundedWithoutLosingDong()
    {
        Assert.Equal(new decimal[] { 67, 66, 67 }, InvoiceAllocation.NetAmounts([100, 100, 100], 100));
    }

    [Fact]
    public void PartialCollectionAndRefundOnlyChangeSelectedLine()
    {
        var invoice = new Invoice(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "TEST");
        invoice.AddLine(new("A", 1, 100));
        invoice.AddLine(new("B", 2, 100));
        var actor = Guid.NewGuid();
        var id = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;
        var detail = new ReceiptDetail(Guid.NewGuid(), actor, null, [new(1, 120, null)], null);
        Assert.True(invoice.RegisterPayment(new(120, "Cash", now, Id: id, Receipt: detail)).IsSuccess);
        Assert.Equal(new decimal[] { 0, 120 }, InvoiceAllocation.Balances(invoice).Paid);
        Assert.True(invoice.RegisterPayment(new(130, "Cash", now)).IsSuccess);
        Assert.True(invoice.RecordRefund(Guid.NewGuid(), id, 70, "Test", null, actor, now).IsSuccess);
        var (_, paid, estimated) = InvoiceAllocation.Balances(invoice);
        Assert.Equal(new decimal[] { 100, 80 }, paid);
        Assert.Equal(invoice.PaidAmount, paid.Sum());
        Assert.True(estimated);
    }
}
