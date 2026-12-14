using DentalManagement.Application.Reports;
using DentalManagement.Domain.Billing;
using Xunit;

namespace DentalManagement.Application.Tests;

public class ClinicDashboardTests
{
    [Theory]
    [InlineData("day", 33)]
    [InlineData("month", 3)]
    [InlineData("year", 2)]
    public void CountsByClinicTime_IncludeEmptyPeriods(string unit, int expected)
    {
        var period = new DashboardPeriod(new(2025, 12, 31), new(2026, 2, 1), unit);
        Assert.Equal(new DateTimeOffset(2025, 12, 30, 17, 0, 0, TimeSpan.Zero), period.Start);
        var result = period.CountActivity([period.Start, period.Start.AddTicks(-1)],
            [period.EndExclusive.AddTicks(-1), period.EndExclusive]);
        Assert.Equal(expected, result.Length);
        Assert.Equal(1, result[0].NewPatients);
        Assert.Equal(1, result[^1].Treatments);
        Assert.Equal(2, result.Sum(i => i.NewPatients + i.Treatments));
    }

    [Fact]
    public void Procedures_AreRankedAndGrouped()
    {
        var list = ClinicDashboardResult.CountProcedures(["Cạo vôi", "Trám răng", " trám RĂNG "]);
        Assert.Equal(new DashboardProcedure("Trám răng", 2), list[0]);
        Assert.Equal(2, list.Length);
    }

    [Fact]
    public void Debts_OnlyOpenInvoices_AfterDiscounts()
    {
        var patient = Guid.NewGuid();
        var clinic = Guid.NewGuid();
        Invoice Create(string code)
        {
            var bill = new Invoice(Guid.NewGuid(), patient, clinic, code);
            bill.AddLine(new InvoiceLine("Trám răng", 1, 500000));
            return bill;
        }

        var partial = Create("1");
        partial.SetDiscount(50000);
        partial.RegisterPayment(new Payment(100000, "Cash", DateTimeOffset.UtcNow));
        var cancelled = Create("2");
        cancelled.Cancel();
        var paid = Create("3");
        paid.RegisterPayment(new Payment(500000, "Cash", DateTimeOffset.UtcNow));
        var result = ClinicDashboardResult.GroupDebts([partial, cancelled, paid, Create("4")],
            new Dictionary<Guid, string> { [patient] = "Bệnh nhân thử" });
        Assert.Equal(new DashboardDebt(patient, "Bệnh nhân thử", 950000, 100000, 850000), Assert.Single(result));
    }
}
