using DentalManagement.Application.Reports;
using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Inventory;
using Xunit;

namespace DentalManagement.Application.Tests;

public class AdminOverviewTests
{
    private static readonly TimeSpan ClinicOffset = TimeSpan.FromHours(7);

    private static DateTimeOffset Local(int year, int month, int day, int hour = 12, int minute = 0, int second = 0) =>
        new(year, month, day, hour, minute, second, ClinicOffset);

    private static Appointment Visit(Guid clinicId, DateTimeOffset startsAt, AppointmentStatus status) =>
        Appointment.Rehydrate(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), clinicId, startsAt, null,
            status, null, startsAt, startsAt);

    private static Invoice InvoiceWithPayment(Guid clinicId, decimal amount, DateTimeOffset paidAt)
    {
        var invoice = new Invoice(Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-" + Guid.NewGuid().ToString("N")[..8]);
        invoice.AddLine(new InvoiceLine("Trám răng", 1, amount));
        invoice.RegisterPayment(new Payment(amount, "Cash", paidAt));
        return invoice;
    }

    private static Invoice UnpaidInvoice(Guid clinicId, decimal amount, bool cancel = false)
    {
        var invoice = new Invoice(Guid.NewGuid(), Guid.NewGuid(), clinicId, "HD-" + Guid.NewGuid().ToString("N")[..8]);
        invoice.AddLine(new InvoiceLine("Trám răng", 1, amount));
        if (cancel) invoice.Cancel();
        return invoice;
    }

    [Fact]
    public void ResolveRange_DefaultsToLast7DaysInclusive()
    {
        var result = AdminOverviewMath.ResolveRange(null, null, new DateOnly(2026, 12, 19));

        Assert.True(result.IsSuccess);
        Assert.Equal(new DateOnly(2026, 12, 13), result.Value.From);
        Assert.Equal(new DateOnly(2026, 12, 19), result.Value.To);
        Assert.Equal(new DateOnly(2026, 12, 6), result.Value.PreviousFrom);
        Assert.Equal(new DateOnly(2026, 12, 12), result.Value.PreviousTo);
    }

    [Fact]
    public void ResolveRange_RejectsReversedAndOver90Days()
    {
        var reversed = AdminOverviewMath.ResolveRange(
            new DateOnly(2026, 12, 20), new DateOnly(2026, 12, 19), new DateOnly(2026, 12, 19));
        Assert.True(reversed.IsFailure);
        Assert.Equal("overview.invalid_range", reversed.Error!.Code);

        var tooLong = AdminOverviewMath.ResolveRange(
            new DateOnly(2026, 1, 1), new DateOnly(2026, 4, 1), new DateOnly(2026, 12, 19));
        Assert.True(tooLong.IsFailure);
        Assert.Equal("overview.invalid_range", tooLong.Error!.Code);

        var exactly90 = AdminOverviewMath.ResolveRange(
            new DateOnly(2026, 1, 1), new DateOnly(2026, 3, 31), new DateOnly(2026, 12, 19));
        Assert.True(exactly90.IsSuccess);
        Assert.Equal(89, exactly90.Value.PreviousTo.DayNumber - exactly90.Value.PreviousFrom.DayNumber);
    }

    [Fact]
    public void BuildTrend_UsesClinicLocalDateAndEmitsZeroDays()
    {
        var clinicId = Guid.NewGuid();
        var appointments = new[]
        {
            // 2026-12-18 17:30 UTC = 2026-12-19 00:30 local (+07)
            Visit(clinicId, new DateTimeOffset(2026, 12, 18, 17, 30, 0, TimeSpan.Zero), AppointmentStatus.Completed),
            // 2026-12-18 16:59:59 UTC = 2026-12-18 23:59:59 local
            Visit(clinicId, new DateTimeOffset(2026, 12, 18, 16, 59, 59, TimeSpan.Zero), AppointmentStatus.Cancelled),
            Visit(clinicId, Local(2026, 12, 17, 9), AppointmentStatus.NoShow)
        };
        var invoices = new[]
        {
            // 2026-12-18 17:30 UTC = 2026-12-19 local
            InvoiceWithPayment(clinicId, 100_000m, new DateTimeOffset(2026, 12, 18, 17, 30, 0, TimeSpan.Zero)),
            InvoiceWithPayment(clinicId, 250_000m, Local(2026, 12, 18, 23, 59, 59))
        };

        var trend = AdminOverviewMath.BuildTrend(
            new DateOnly(2026, 12, 17), new DateOnly(2026, 12, 19), appointments, invoices);

        Assert.Equal(3, trend.Length);
        Assert.Equal(["2026-12-17", "2026-12-18", "2026-12-19"], trend.Select(point => point.DateKey).ToArray());

        Assert.Equal(new AdminOverviewTrendPoint("2026-12-17", 1, 0, 0, 1, 0m), trend[0]);
        Assert.Equal(new AdminOverviewTrendPoint("2026-12-18", 1, 0, 1, 0, 250_000m), trend[1]);
        Assert.Equal(new AdminOverviewTrendPoint("2026-12-19", 1, 1, 0, 0, 100_000m), trend[2]);
    }

    [Fact]
    public void Summarize_ComputesCurrentAndPreviousTotals()
    {
        var clinicId = Guid.NewGuid();
        var range = AdminOverviewMath.ResolveRange(
            new DateOnly(2026, 12, 13), new DateOnly(2026, 12, 19), new DateOnly(2026, 12, 19)).Value;
        Assert.Equal(7, range.To.DayNumber - range.From.DayNumber + 1);
        Assert.Equal(7, range.PreviousTo.DayNumber - range.PreviousFrom.DayNumber + 1);

        var appointments = new[]
        {
            Visit(clinicId, Local(2026, 12, 13, 8), AppointmentStatus.Completed),
            Visit(clinicId, Local(2026, 12, 14, 8), AppointmentStatus.Cancelled),
            Visit(clinicId, Local(2026, 12, 15, 8), AppointmentStatus.NoShow),
            Visit(clinicId, Local(2026, 12, 19, 23, 50), AppointmentStatus.Confirmed),
            Visit(clinicId, Local(2026, 12, 12, 8), AppointmentStatus.Completed),
            Visit(clinicId, Local(2026, 12, 6, 8), AppointmentStatus.Cancelled),
            Visit(clinicId, Local(2026, 12, 5, 8), AppointmentStatus.Completed),
            Visit(clinicId, Local(2026, 12, 20, 8), AppointmentStatus.Completed)
        };
        var invoices = new[]
        {
            InvoiceWithPayment(clinicId, 100_000m, Local(2026, 12, 13, 0, 0, 0)),
            InvoiceWithPayment(clinicId, 50_000m, Local(2026, 12, 12, 23, 59, 59)),
            InvoiceWithPayment(clinicId, 999_000m, Local(2026, 12, 20, 0, 0, 0)),
            InvoiceWithPayment(clinicId, 888_000m, Local(2026, 12, 5, 23, 59, 59)),
            UnpaidInvoice(clinicId, 300_000m),
            UnpaidInvoice(clinicId, 400_000m, cancel: true)
        };
        var items = new[]
        {
            InventoryItem.Create(clinicId, "VT01", "Gạc", "Vật tư y tế", "Gói", 5, null, Local(2026, 12, 1, 8)).Value!,
            InventoryItem.Create(clinicId, "VT02", "Kim", "Vật tư y tế", "Hộp", 2, null, Local(2026, 12, 1, 8)).Value!
        };
        var batches = new[]
        {
            new InventoryBatch(Guid.NewGuid(), clinicId, items[0].Id, "L1", new DateOnly(2026, 12, 29), 3),
            new InventoryBatch(Guid.NewGuid(), clinicId, items[1].Id, "L2", new DateOnly(2027, 2, 20), 10),
            new InventoryBatch(Guid.NewGuid(), clinicId, items[0].Id, "L3", new DateOnly(2026, 12, 24), 0)
        };

        var (branch, previous) = AdminOverviewMath.Summarize(
            clinicId, "Chi nhánh A", true, appointments, invoices, items, batches,
            range.From, range.To, range.PreviousFrom, range.PreviousTo, new DateOnly(2026, 12, 19));

        Assert.Equal(clinicId, branch.ClinicId);
        Assert.Equal("Chi nhánh A", branch.ClinicName);
        Assert.True(branch.IsActive);
        Assert.Equal(7, branch.Appointments.Count);
        foreach (var status in Enum.GetValues<AppointmentStatus>())
            Assert.True(branch.Appointments.ContainsKey(status.ToString()), status.ToString());
        Assert.Equal(1, branch.Appointments["Completed"]);
        Assert.Equal(1, branch.Appointments["Cancelled"]);
        Assert.Equal(1, branch.Appointments["NoShow"]);
        Assert.Equal(1, branch.Appointments["Confirmed"]);
        Assert.Equal(0, branch.Appointments["InProgress"]);
        Assert.Equal(4, branch.TotalAppointments);
        Assert.Equal(1, branch.CompletedVisits);
        Assert.Equal(1, branch.CancelledAppointments);
        Assert.Equal(1, branch.NoShowAppointments);
        Assert.Equal(0, branch.InProgress);
        Assert.Equal(100_000m, branch.TotalCollected);
        Assert.Equal(300_000m, branch.OutstandingAmount);
        Assert.Equal(1, branch.LowStockItems);
        Assert.Equal(1, branch.ExpiringBatches);

        Assert.Equal(new AdminOverviewPreviousTotals(2, 1, 1, 0, 50_000m), previous);
    }
}
