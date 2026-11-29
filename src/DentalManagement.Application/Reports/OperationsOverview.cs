using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Reports;

public sealed record BranchOverview(
    Guid ClinicId, string ClinicName, bool IsActive, IReadOnlyDictionary<string, int> Appointments,
    decimal TotalCollected, int CompletedVisits, int CancelledAppointments, int InProgress,
    int LowStockItems, int ExpiringBatches, decimal OutstandingAmount);

public sealed record OperationsOverviewResult(DateOnly Date, DateTimeOffset UpdatedAt, IReadOnlyList<BranchOverview> Branches);

public sealed class OperationsOverview(
    IClinicRepository clinics, IAppointmentRepository appointments, IInvoiceRepository invoices,
    IInventoryItemRepository items, IInventoryBatchRepository batches, IClock clock)
{
    public async Task<Result<OperationsOverviewResult>> GetAsync(Guid? clinicId, DateOnly? date, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var day = date ?? DateOnly.FromDateTime(now.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        if (day == DateOnly.MinValue || day == DateOnly.MaxValue)
            return Result<OperationsOverviewResult>.Failure("overview.invalid_date", "Ngày báo cáo không hợp lệ.");

        IReadOnlyList<Clinic> selectedClinics;
        if (clinicId.HasValue)
        {
            if (await clinics.GetByIdAsync(clinicId.Value, ct) is not { } clinic)
                return Result<OperationsOverviewResult>.Failure("clinic.not_found", "Không tìm thấy chi nhánh.");
            selectedClinics = [clinic];
        }
        else
        {
            selectedClinics = await clinics.GetAllAsync(activeOnly: false, ct);
        }

        var from = new DateTimeOffset(day.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime();
        var to = from.AddDays(1);
        var stockDate = DateOnly.FromDateTime(now.UtcDateTime);
        var branches = new List<BranchOverview>();
        foreach (var clinic in selectedClinics.OrderBy(location => location.Name))
            branches.Add(await GetBranchAsync(clinic, day, stockDate, from, to, ct));
        return Result<OperationsOverviewResult>.Success(new(day, now, branches));
    }

    private async Task<BranchOverview> GetBranchAsync(
        Clinic clinic, DateOnly day, DateOnly stockDate, DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        var appointmentTask = appointments.GetByClinicAndDateAsync(clinic.Id, day, ct);
        var invoiceTask = invoices.GetForFinancialReportAsync(clinic.Id, from, to.AddTicks(-1), ct);
        var itemTask = items.ListByClinicAsync(clinic.Id, null, ct);
        var batchTask = batches.ListByClinicAsync(clinic.Id, ct);
        await Task.WhenAll(appointmentTask, invoiceTask, itemTask, batchTask);

        var visits = await appointmentTask;
        var counts = visits.GroupBy(visit => visit.Status).ToDictionary(group => group.Key, group => group.Count());
        var allInvoices = await invoiceTask;
        var total = allInvoices.SelectMany(invoice => invoice.Payments)
            .Where(payment => payment.PaidAt >= from && payment.PaidAt < to)
            .Sum(payment => payment.Amount);
        var outstanding = allInvoices.Where(invoice => invoice.Status != InvoiceStatus.Cancelled)
            .Sum(invoice => invoice.OutstandingAmount);
        var activeItems = (await itemTask).Where(item => item.IsActive).ToDictionary(item => item.Id);
        var currentBatches = (await batchTask)
            .Where(batch => batch.QuantityOnHand > 0 && batch.ExpirationDate >= stockDate && activeItems.ContainsKey(batch.InventoryItemId))
            .ToArray();
        var stocks = currentBatches.GroupBy(batch => batch.InventoryItemId)
            .ToDictionary(group => group.Key, group => group.Sum(batch => (long)batch.QuantityOnHand));
        var low = activeItems.Values.Count(item => stocks.GetValueOrDefault(item.Id) <= item.MinimumStock);
        var expiring = currentBatches.Count(batch => batch.ExpirationDate.DayNumber - stockDate.DayNumber <= 30);
        return new(clinic.Id, clinic.Name, clinic.IsActive,
            Enum.GetValues<AppointmentStatus>().ToDictionary(status => status.ToString(), status => counts.GetValueOrDefault(status)),
            total, counts.GetValueOrDefault(AppointmentStatus.Completed), counts.GetValueOrDefault(AppointmentStatus.Cancelled),
            counts.GetValueOrDefault(AppointmentStatus.InProgress), low, expiring, outstanding);
    }
}
