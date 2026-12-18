using System.Globalization;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Inventory;

namespace DentalManagement.Application.Reports;

public sealed record AdminOverviewResult(
    DateOnly From, DateOnly To, DateTimeOffset UpdatedAt,
    AdminOverviewTotals Totals, AdminOverviewPreviousTotals PreviousTotals,
    IReadOnlyList<AdminBranchOverview> Branches, IReadOnlyList<AdminOverviewTrendPoint> Trend);

public sealed record AdminOverviewTotals(
    int TotalAppointments, int CompletedVisits, int CancelledAppointments, int NoShowAppointments, int InProgress,
    decimal TotalCollected, decimal OutstandingAmount, int LowStockItems, int ExpiringBatches,
    int ActiveClinics, int TotalClinics);

public sealed record AdminOverviewPreviousTotals(
    int TotalAppointments, int CompletedVisits, int CancelledAppointments, int NoShowAppointments,
    decimal TotalCollected);

public sealed record AdminBranchOverview(
    Guid ClinicId, string ClinicName, bool IsActive, IReadOnlyDictionary<string, int> Appointments,
    int TotalAppointments, int CompletedVisits, int CancelledAppointments, int NoShowAppointments, int InProgress,
    decimal TotalCollected, decimal OutstandingAmount, int LowStockItems, int ExpiringBatches);

public sealed record AdminOverviewTrendPoint(
    string DateKey, int Appointments, int CompletedVisits, int CancelledVisits, int NoShowVisits,
    decimal TotalCollected);

public static class AdminOverviewMath
{
    private const int MaxRangeDays = 90;

    public static Result<(DateOnly From, DateOnly To, DateOnly PreviousFrom, DateOnly PreviousTo)> ResolveRange(
        DateOnly? from, DateOnly? to, DateOnly today)
    {
        var end = to ?? today;
        DateOnly start;
        if (from is { } explicitFrom)
            start = explicitFrom;
        else if (today.Year is >= 1900 and < 9999)
            start = today.AddDays(-(7 - 1));
        else
            return Result<(DateOnly, DateOnly, DateOnly, DateOnly)>.Failure(
                "overview.invalid_range", "Khoảng thời gian không hợp lệ.");

        var validYear = start.Year is >= 1900 and < 9999 && end.Year is >= 1900 and < 9999;
        if (!validYear || start > end || end.DayNumber - start.DayNumber + 1 > MaxRangeDays)
            return Result<(DateOnly, DateOnly, DateOnly, DateOnly)>.Failure(
                "overview.invalid_range", "Khoảng thời gian không hợp lệ. Vui lòng chọn tối đa 90 ngày và ngày bắt đầu không sau ngày kết thúc.");

        var length = end.DayNumber - start.DayNumber + 1;
        var previousTo = start.AddDays(-1);
        var previousFrom = start.AddDays(-length);
        return Result<(DateOnly, DateOnly, DateOnly, DateOnly)>.Success((start, end, previousFrom, previousTo));
    }

    public static AdminOverviewTrendPoint[] BuildTrend(
        DateOnly from, DateOnly to,
        IEnumerable<Appointment> appointments, IEnumerable<Invoice> invoices)
    {
        var visitsByDate = appointments
            .Select(visit => (Date: LocalDate(visit.StartsAt), visit.Status))
            .Where(visit => visit.Date >= from && visit.Date <= to)
            .GroupBy(visit => visit.Date)
            .ToDictionary(group => group.Key, group => group.Select(visit => visit.Status).ToList());
        var collectedByDate = invoices
            .SelectMany(invoice => invoice.Payments)
            .Select(payment => (Date: LocalDate(payment.PaidAt), payment.Amount))
            .Where(payment => payment.Date >= from && payment.Date <= to)
            .GroupBy(payment => payment.Date)
            .ToDictionary(group => group.Key, group => group.Sum(payment => payment.Amount));

        var trend = new List<AdminOverviewTrendPoint>();
        for (var day = from; day <= to; day = day.AddDays(1))
        {
            var visits = visitsByDate.GetValueOrDefault(day);
            trend.Add(new AdminOverviewTrendPoint(
                day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                visits?.Count ?? 0,
                visits?.Count(status => status == AppointmentStatus.Completed) ?? 0,
                visits?.Count(status => status == AppointmentStatus.Cancelled) ?? 0,
                visits?.Count(status => status == AppointmentStatus.NoShow) ?? 0,
                collectedByDate.GetValueOrDefault(day)));
        }
        return trend.ToArray();
    }

    public static (AdminBranchOverview Branch, AdminOverviewPreviousTotals Previous) Summarize(
        Guid clinicId, string clinicName, bool isActive,
        IEnumerable<Appointment> appointments, IEnumerable<Invoice> invoices,
        IEnumerable<InventoryItem> items, IEnumerable<InventoryBatch> batches,
        DateOnly from, DateOnly to, DateOnly previousFrom, DateOnly previousTo, DateOnly stockDate)
    {
        var datedVisits = appointments
            .Select(visit => (Date: LocalDate(visit.StartsAt), visit.Status))
            .ToList();
        var currentStatuses = datedVisits
            .Where(visit => visit.Date >= from && visit.Date <= to)
            .Select(visit => visit.Status)
            .ToList();
        var previousStatuses = datedVisits
            .Where(visit => visit.Date >= previousFrom && visit.Date <= previousTo)
            .Select(visit => visit.Status)
            .ToList();
        var counts = currentStatuses.GroupBy(status => status).ToDictionary(group => group.Key, group => group.Count());
        var statusCounts = Enum.GetValues<AppointmentStatus>()
            .ToDictionary(status => status.ToString(), status => counts.GetValueOrDefault(status));

        var allPayments = invoices.SelectMany(invoice => invoice.Payments).ToList();
        var totalCollected = allPayments
            .Where(payment => InRange(LocalDate(payment.PaidAt), from, to))
            .Sum(payment => payment.Amount);
        var previousCollected = allPayments
            .Where(payment => InRange(LocalDate(payment.PaidAt), previousFrom, previousTo))
            .Sum(payment => payment.Amount);
        var outstanding = invoices
            .Where(invoice => invoice.Status != InvoiceStatus.Cancelled)
            .Sum(invoice => invoice.OutstandingAmount);

        var activeItems = items.Where(item => item.IsActive).ToDictionary(item => item.Id);
        var currentBatches = batches
            .Where(batch => batch.QuantityOnHand > 0 && batch.ExpirationDate >= stockDate && activeItems.ContainsKey(batch.InventoryItemId))
            .ToArray();
        var stocks = currentBatches
            .GroupBy(batch => batch.InventoryItemId)
            .ToDictionary(group => group.Key, group => group.Sum(batch => (long)batch.QuantityOnHand));
        var lowStockItems = activeItems.Values.Count(item => stocks.GetValueOrDefault(item.Id) <= item.MinimumStock);
        var expiringBatches = currentBatches.Count(batch => batch.ExpirationDate.DayNumber - stockDate.DayNumber <= 30);

        var branch = new AdminBranchOverview(
            clinicId, clinicName, isActive, statusCounts,
            currentStatuses.Count,
            currentStatuses.Count(status => status == AppointmentStatus.Completed),
            currentStatuses.Count(status => status == AppointmentStatus.Cancelled),
            currentStatuses.Count(status => status == AppointmentStatus.NoShow),
            currentStatuses.Count(status => status == AppointmentStatus.InProgress),
            totalCollected, outstanding, lowStockItems, expiringBatches);
        var previous = new AdminOverviewPreviousTotals(
            previousStatuses.Count,
            previousStatuses.Count(status => status == AppointmentStatus.Completed),
            previousStatuses.Count(status => status == AppointmentStatus.Cancelled),
            previousStatuses.Count(status => status == AppointmentStatus.NoShow),
            previousCollected);
        return (branch, previous);
    }

    private static DateOnly LocalDate(DateTimeOffset timestamp) =>
        DateOnly.FromDateTime(timestamp.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);

    private static bool InRange(DateOnly date, DateOnly from, DateOnly to) => date >= from && date <= to;
}

public sealed class AdminOverview(
    IClinicRepository clinics, IAppointmentRepository appointments, IInvoiceRepository invoices,
    IInventoryItemRepository items, IInventoryBatchRepository batches, IClock clock)
{
    public async Task<Result<AdminOverviewResult>> GetAsync(
        Guid? clinicId, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        var range = AdminOverviewMath.ResolveRange(from, to, today);
        if (range.IsFailure)
            return Result<AdminOverviewResult>.Failure(range.Error!.Code, range.Error.Message);
        var (start, end, previousFrom, previousTo) = range.Value;

        IReadOnlyList<Clinic> selectedClinics;
        if (clinicId.HasValue)
        {
            if (await clinics.GetByIdAsync(clinicId.Value, ct) is not { } clinic)
                return Result<AdminOverviewResult>.Failure("clinic.not_found", "Không tìm thấy chi nhánh.");
            selectedClinics = [clinic];
        }
        else
        {
            selectedClinics = await clinics.GetAllAsync(activeOnly: false, ct);
        }

        var rangeStartUtc = LocalMidnight(previousFrom);
        var rangeEndExclusiveUtc = LocalMidnight(end.AddDays(1));
        var stockDate = DateOnly.FromDateTime(now.UtcDateTime);
        var branches = new List<AdminBranchOverview>();
        var allAppointments = new List<Appointment>();
        var allInvoices = new List<Invoice>();
        var previousTotals = new AdminOverviewPreviousTotals(0, 0, 0, 0, 0m);

        foreach (var clinic in selectedClinics.OrderBy(location => location.Name))
        {
            var appointmentTask = appointments.GetByDateRangeAsync(rangeStartUtc, rangeEndExclusiveUtc, null, clinic.Id, ct);
            var invoiceTask = invoices.GetForFinancialReportAsync(clinic.Id, rangeStartUtc, rangeEndExclusiveUtc.AddTicks(-1), ct);
            var itemTask = items.ListByClinicAsync(clinic.Id, null, ct);
            var batchTask = batches.ListByClinicAsync(clinic.Id, ct);
            await Task.WhenAll(appointmentTask, invoiceTask, itemTask, batchTask);

            var clinicAppointments = await appointmentTask;
            var clinicInvoices = await invoiceTask;
            allAppointments.AddRange(clinicAppointments);
            allInvoices.AddRange(clinicInvoices);

            var (branch, previous) = AdminOverviewMath.Summarize(
                clinic.Id, clinic.Name, clinic.IsActive,
                clinicAppointments, clinicInvoices, await itemTask, await batchTask,
                start, end, previousFrom, previousTo, stockDate);
            branches.Add(branch);
            previousTotals = new(
                previousTotals.TotalAppointments + previous.TotalAppointments,
                previousTotals.CompletedVisits + previous.CompletedVisits,
                previousTotals.CancelledAppointments + previous.CancelledAppointments,
                previousTotals.NoShowAppointments + previous.NoShowAppointments,
                previousTotals.TotalCollected + previous.TotalCollected);
        }

        var totals = new AdminOverviewTotals(
            branches.Sum(branch => branch.TotalAppointments),
            branches.Sum(branch => branch.CompletedVisits),
            branches.Sum(branch => branch.CancelledAppointments),
            branches.Sum(branch => branch.NoShowAppointments),
            branches.Sum(branch => branch.InProgress),
            branches.Sum(branch => branch.TotalCollected),
            branches.Sum(branch => branch.OutstandingAmount),
            branches.Sum(branch => branch.LowStockItems),
            branches.Sum(branch => branch.ExpiringBatches),
            selectedClinics.Count(clinic => clinic.IsActive),
            selectedClinics.Count);
        var trend = AdminOverviewMath.BuildTrend(start, end, allAppointments, allInvoices);
        return Result<AdminOverviewResult>.Success(new AdminOverviewResult(
            start, end, now, totals, previousTotals, branches, trend));
    }

    private static DateTimeOffset LocalMidnight(DateOnly date) =>
        new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime();
}
