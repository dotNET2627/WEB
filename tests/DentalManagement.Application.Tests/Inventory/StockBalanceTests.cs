using DentalManagement.Application.Inventory.Documents;
using Xunit;

namespace DentalManagement.Application.Tests.Inventory;

public class StockBalanceTests
{
    [Fact]
    public void UsesVietnamDatesAndReversesOnlyTransactionsAfterEnd()
    {
        var day = new DateOnly(2026, 12, 14);
        var start = new DateTimeOffset(2026, 12, 13, 17, 0, 0, TimeSpan.Zero);
        var total = new StockBalance(Guid.NewGuid(), 0, 0, 0, 14);
        total = total.Apply(day, day, start.AddSeconds(-1), "Import", 5, null)
            .Apply(day, day, start, "Import", 10, null)
            .Apply(day, day, start, "PrescriptionDispense", 2, null)
            .Apply(day, day, start.AddDays(1).AddSeconds(-1), "Disposal", 1, null)
            .Apply(day, day, start.AddDays(1), "Import", 5, null)
            .Apply(day, day, start.AddDays(1), "ProcedureExport", 3, null);
        Assert.Equal(10, total.Imported);
        Assert.Equal(2, total.Exported);
        Assert.Equal(1, total.Disposed);
        Assert.Equal(12, total.Remaining);
    }

    [Fact]
    public void CurrentStockIncludesPriorBalancesAndCountsAllMovements()
    {
        var total = new StockBalance(Guid.NewGuid(), 0, 0, 0, 198);
        for (var i = 0; i < 205; i++)
            total = total.Apply(null, null, DateTimeOffset.UtcNow, "Import", 1, null);
        total = total.Apply(null, null, DateTimeOffset.UtcNow, "TransferOut", 7, null);
        Assert.Equal(205, total.Imported);
        Assert.Equal(7, total.Exported);
        Assert.Equal(198, total.Remaining);
    }
}
