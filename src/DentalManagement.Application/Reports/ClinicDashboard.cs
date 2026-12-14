using DentalManagement.Application.Appointments;
using DentalManagement.Domain.Billing;

namespace DentalManagement.Application.Reports;

public interface IClinicDashboard
{
    Task<ClinicDashboardResult> GetAsync(Guid clinicId, DashboardPeriod period, CancellationToken ct);
}

public sealed record DashboardPeriod(DateOnly From, DateOnly To, string Unit)
{
    public DateTimeOffset Start => LocalMidnight(From);
    public DateTimeOffset EndExclusive => LocalMidnight(To.AddDays(1));

    private static DateTimeOffset LocalMidnight(DateOnly date) =>
        new DateTimeOffset(date.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime();

    public bool IsValid => From.Year >= 1900 && To.Year < 9999 && From <= To &&
        Unit is "day" or "month" or "year";

    private DateOnly Bucket(DateOnly date) => Unit switch
    {
        "year" => new DateOnly(date.Year, 1, 1),
        "month" => new DateOnly(date.Year, date.Month, 1),
        _ => date
    };

    private DateOnly Next(DateOnly date) => Unit switch
    {
        "year" => date.AddYears(1),
        "month" => date.AddMonths(1),
        _ => date.AddDays(1)
    };

    public IEnumerable<DateOnly> Buckets()
    {
        for (var day = Bucket(From); day <= To; day = Next(day))
            yield return day;
    }

    public DashboardActivity[] CountActivity(IEnumerable<DateTimeOffset> registrations,
        IEnumerable<DateTimeOffset> treatments)
    {
        var start = Start;
        var end = EndExclusive;
        Dictionary<DateOnly, int> Counts(IEnumerable<DateTimeOffset> dates) =>
            dates.Where(t => t >= start && t < end)
                .GroupBy(t => Bucket(DateOnly.FromDateTime(t.ToOffset(AppointmentSchedule.ClinicOffset).DateTime)))
                .ToDictionary(g => g.Key, g => g.Count());
        var patients = Counts(registrations);
        var steps = Counts(treatments);
        return Buckets().Select(date => new DashboardActivity(date,
            patients.GetValueOrDefault(date), steps.GetValueOrDefault(date))).ToArray();
    }
}

public sealed record DashboardActivity(DateOnly Date, int NewPatients, int Treatments);
public sealed record DashboardProcedure(string Name, int Count);
public sealed record DashboardDebt(Guid PatientId, string PatientName, decimal Total, decimal Paid, decimal Remaining);
public sealed record ClinicDashboardResult(
    DashboardActivity[] Activity, DashboardProcedure[] Procedures, DashboardDebt[] Debts)
{
    public static DashboardProcedure[] CountProcedures(IEnumerable<string> names) =>
        names.Select(n => string.IsNullOrWhiteSpace(n) ? "Chưa đặt tên" : n.Trim())
            .GroupBy(n => n, StringComparer.OrdinalIgnoreCase)
            .Select(g => new DashboardProcedure(g.Key, g.Count()))
            .OrderByDescending(p => p.Count).ThenBy(p => p.Name).ToArray();

    public static DashboardDebt[] GroupDebts(IEnumerable<Invoice> invoices,
        IReadOnlyDictionary<Guid, string> names) =>
        invoices.Where(i => i.Status is InvoiceStatus.Unpaid or InvoiceStatus.PartiallyPaid && i.OutstandingAmount > 0)
            .GroupBy(i => i.PatientId)
            .Select(g => new DashboardDebt(g.Key, names.GetValueOrDefault(g.Key) ?? "Hồ sơ đã lưu trữ",
                g.Sum(i => i.TotalAmount), g.Sum(i => i.PaidAmount), g.Sum(i => i.OutstandingAmount)))
            .OrderByDescending(d => d.Remaining).ThenBy(d => d.PatientName).ThenBy(d => d.PatientId).ToArray();
}
