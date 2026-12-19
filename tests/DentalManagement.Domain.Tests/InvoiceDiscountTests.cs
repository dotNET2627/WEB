using DentalManagement.Domain.Billing;
using Xunit;

namespace DentalManagement.Domain.Tests;

public class InvoiceDiscountTests
{
    private static Invoice CreateInvoiceWithService(decimal unitPrice = 1_000_000m)
    {
        var invoice = new Invoice(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), "INV-001");
        invoice.AddLine(new InvoiceLine("Cạo vôi răng", 1, unitPrice));
        return invoice;
    }

    [Fact]
    public void SetDiscount_ShouldSucceed_WhenInvoiceIsUnpaid()
    {
        var invoice = CreateInvoiceWithService();

        var result = invoice.SetDiscount(discountPercent: 10m);

        Assert.True(result.IsSuccess);
        Assert.Equal(100_000m, invoice.DiscountValue);
        Assert.Equal(900_000m, invoice.TotalAmount);
        Assert.Null(invoice.AppliedPromoCode);
    }

    [Fact]
    public void ClearDiscount_ShouldResetAllDiscountFields_WhenInvoiceIsUnpaid()
    {
        var invoice = CreateInvoiceWithService();
        invoice.ApplyPromotion("HE2026", 200_000m);

        var result = invoice.ClearDiscount();

        Assert.True(result.IsSuccess);
        Assert.Equal(0m, invoice.DiscountAmount);
        Assert.Equal(0m, invoice.DiscountPercent);
        Assert.Null(invoice.AppliedPromoCode);
        Assert.Equal(1_000_000m, invoice.TotalAmount);
    }

    [Fact]
    public void SetDiscount_ShouldFail_WhenInvoiceIsPartiallyPaidOrPaid()
    {
        var invoice = CreateInvoiceWithService();
        invoice.RegisterPayment(new Payment(200_000m, "Cash", DateTimeOffset.UtcNow));
        Assert.Equal(InvoiceStatus.PartiallyPaid, invoice.Status);

        var partialResult = invoice.SetDiscount(discountAmount: 100_000m);
        Assert.True(partialResult.IsFailure);
        Assert.Equal("invoice.already_has_payments", partialResult.Error!.Code);

        invoice.RegisterPayment(new Payment(800_000m, "Cash", DateTimeOffset.UtcNow));
        Assert.Equal(InvoiceStatus.Paid, invoice.Status);

        var paidResult = invoice.SetDiscount(discountAmount: 50_000m);
        Assert.True(paidResult.IsFailure);
        Assert.Equal("invoice.already_has_payments", paidResult.Error!.Code);
    }

    [Fact]
    public void SetDiscount_ShouldFail_WhenInvoiceIsCancelled()
    {
        var invoice = CreateInvoiceWithService();
        invoice.Cancel();

        var result = invoice.SetDiscount(discountAmount: 50_000m);

        Assert.True(result.IsFailure);
        Assert.Equal("invoice.cancelled", result.Error!.Code);
    }
}
