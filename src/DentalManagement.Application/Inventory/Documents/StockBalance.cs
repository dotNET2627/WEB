namespace DentalManagement.Application.Inventory.Documents;

public sealed record StockBalance(Guid ItemId, long Imported, long Exported, long Disposed, long Remaining)
{
    public StockBalance Apply(DateOnly? from, DateOnly? to, DateTimeOffset at, string type, int quantity, string? note)
    {
        var day = DateOnly.FromDateTime(at.ToOffset(TimeSpan.FromHours(7)).DateTime);
        if (day < from) return this;
        var increase = type is "Import" or "TransferIn" or "TransferReturn" or "CountIncrease" or "PrescriptionReturn" ||
            type == "Adjustment" && note?.StartsWith("Kiểm kê kho (+", StringComparison.Ordinal) == true;

        // Tồn cuối kỳ = tồn thực tế hiện tại đảo ngược các giao dịch sau ngày chốt.
        if (day > to) return this with { Remaining = Remaining + (increase ? -quantity : quantity) };
        return type switch
        {
            "Disposal" => this with { Disposed = Disposed + quantity },
            "PrescriptionReturn" => this with { Exported = Exported - quantity },
            _ when increase => this with { Imported = Imported + quantity },
            _ => this with { Exported = Exported + quantity }
        };
    }
}
