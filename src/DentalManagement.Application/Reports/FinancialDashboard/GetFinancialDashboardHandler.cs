using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.Reports.GetFinancialReport;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;
using FluentValidation;

namespace DentalManagement.Application.Reports.FinancialDashboard;

public sealed class GetFinancialDashboardHandler
    : IQueryHandler<GetFinancialDashboardQuery, Result<FinancialDashboardDto>>
{
    private readonly IInvoiceRepository _invoices;
    private readonly IExpenseRepository _expenses;
    private readonly IPatientRepository _patients;
    private readonly IClock _clock;
    private readonly IValidator<GetFinancialDashboardQuery> _validator;

    public GetFinancialDashboardHandler(
        IInvoiceRepository invoices,
        IExpenseRepository expenses,
        IPatientRepository patients,
        IClock clock,
        IValidator<GetFinancialDashboardQuery> validator)
    {
        _invoices = invoices;
        _expenses = expenses;
        _patients = patients;
        _clock = clock;
        _validator = validator;
    }

    public async Task<Result<FinancialDashboardDto>> Handle(
        GetFinancialDashboardQuery query,
        CancellationToken cancellationToken)
    {
        var validation = await _validator.ValidateAsync(query, cancellationToken);
        if (!validation.IsValid)
        {
            return Result<FinancialDashboardDto>.Failure(
                "financial_dashboard.invalid_query",
                string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));
        }

        var (from, to) = ResolveDateRange(query, _clock.UtcNow);
        var duration = to - from;
        var prevTo = from.AddTicks(-1);
        var prevFrom = prevTo - duration;

        // Fetch invoices covering [prevFrom, to] (also includes all Unpaid/PartiallyPaid invoices for debt snapshot)
        var invoicesTask = _invoices.GetForFinancialReportAsync(query.ClinicId, prevFrom, to, cancellationToken);
        var expensesTask = _expenses.GetByClinicAsync(query.ClinicId, prevFrom, to, null, cancellationToken);
        await Task.WhenAll(invoicesTask, expensesTask);

        var allInvoices = await invoicesTask;
        // Only Active AND Paid expenses represent actual cash outflow in Financial Dashboard & Expense Breakdown.
        // Unpaid stock-receipt payables remain tracked in Expense Management until paid.
        var allExpenses = (await expensesTask)
            .Where(e => e.Status == ExpenseStatus.Active && e.PaymentStatus == ExpensePaymentStatus.Paid)
            .ToList();

        // Patient lookup for transactions & debtors
        var patientIds = allInvoices.Select(i => i.PatientId).Distinct().ToList();
        var patients = patientIds.Count > 0
            ? await _patients.GetByIdsAsync(query.ClinicId, patientIds, cancellationToken)
            : [];
        var patientMap = patients.ToDictionary(p => p.Id);

        // 1. Current & Previous Collected Revenue (from Invoice.Payments; refunds have negative Amount)
        decimal currentCollected = 0m;
        decimal previousCollected = 0m;
        var currentPaymentsForChart = new List<(DateTimeOffset PaidAt, decimal Amount)>();
        var transactions = new List<FinancialPaymentTransactionDto>();

        foreach (var inv in allInvoices)
        {
            patientMap.TryGetValue(inv.PatientId, out var patient);
            var patientName = patient?.FullName ?? "–";
            var patientCode = patient?.PatientCode;

            foreach (var p in inv.Payments)
            {
                if (p.PaidAt >= from && p.PaidAt <= to)
                {
                    currentCollected += p.Amount;
                    currentPaymentsForChart.Add((p.PaidAt, p.Amount));
                    transactions.Add(new FinancialPaymentTransactionDto(
                        p.Id,
                        inv.Id,
                        inv.InvoiceNumber,
                        inv.PatientId,
                        patientName,
                        patientCode,
                        p.Amount,
                        p.Method,
                        p.PaidAt,
                        p.Reference,
                        p.Note,
                        p.RefundedPaymentId));
                }
                else if (p.PaidAt >= prevFrom && p.PaidAt <= prevTo)
                {
                    previousCollected += p.Amount;
                }
            }
        }

        transactions = transactions.OrderByDescending(t => t.PaidAt).ToList();

        // 2. Invoiced Revenue (non-cancelled invoices issued in current period)
        var issuedInvoices = allInvoices
            .Where(i => i.IssuedAt >= from && i.IssuedAt <= to && i.Status != InvoiceStatus.Cancelled)
            .ToList();

        decimal invoicedRevenue = issuedInvoices.Sum(i => i.TotalAmount);
        int paidInFullCount = issuedInvoices.Count(i => i.Status == InvoiceStatus.Paid);
        int partiallyPaidCount = issuedInvoices.Count(i => i.Status == InvoiceStatus.PartiallyPaid);
        int unpaidCount = issuedInvoices.Count(i => i.Status == InvoiceStatus.Unpaid);

        // 3. Expenses (Active expenses only)
        var currentExpenses = allExpenses
            .Where(e => e.ExpenseDate >= from && e.ExpenseDate <= to)
            .ToList();
        var previousExpenses = allExpenses
            .Where(e => e.ExpenseDate >= prevFrom && e.ExpenseDate <= prevTo)
            .ToList();

        decimal totalExpenses = currentExpenses.Sum(e => e.Amount);
        decimal previousTotalExpenses = previousExpenses.Sum(e => e.Amount);

        // 4. Net Cash Flow
        decimal netCashFlow = currentCollected - totalExpenses;
        decimal previousNetCashFlow = previousCollected - previousTotalExpenses;

        // 5. Outstanding Debt (current snapshot across all non-cancelled invoices)
        var debtors = allInvoices
            .Where(i => i.Status != InvoiceStatus.Cancelled && i.OutstandingAmount > 0)
            .GroupBy(i => i.PatientId)
            .Select(group =>
            {
                patientMap.TryGetValue(group.Key, out var patient);
                return new PatientDebtSummaryDto(
                    group.Key,
                    patient?.FullName ?? "–",
                    patient?.PatientCode,
                    patient?.PhoneNumber,
                    group.Count(),
                    group.Sum(i => i.OutstandingAmount),
                    group.Max(i => i.IssuedAt));
            })
            .OrderByDescending(d => d.TotalDebt)
            .ToList();

        decimal outstandingDebt = debtors.Sum(d => d.TotalDebt);

        // 6. Expense Breakdown by Category
        var expenseBreakdown = currentExpenses
            .GroupBy(e => e.Category.ToString())
            .Select(g =>
            {
                var amount = g.Sum(e => e.Amount);
                var percentage = totalExpenses > 0m ? Math.Round(amount / totalExpenses * 100m, 1) : 0m;
                return new ExpenseCategoryBreakdownDto(g.Key, amount, percentage);
            })
            .OrderByDescending(b => b.Amount)
            .ToList();

        // 7. Time-series Chart Data (in clinic local timezone)
        var chartData = BuildChartData(from, to, currentPaymentsForChart, currentExpenses);

        var dto = new FinancialDashboardDto(
            query.ClinicId,
            from,
            to,
            query.Preset,
            invoicedRevenue,
            currentCollected,
            totalExpenses,
            netCashFlow,
            outstandingDebt,
            transactions.Count,
            issuedInvoices.Count,
            paidInFullCount,
            partiallyPaidCount,
            unpaidCount,
            currentExpenses.Count,
            ComputeChangePercent(currentCollected, previousCollected),
            ComputeChangePercent(totalExpenses, previousTotalExpenses),
            ComputeChangePercent(netCashFlow, previousNetCashFlow),
            chartData,
            expenseBreakdown,
            transactions,
            debtors);

        return Result<FinancialDashboardDto>.Success(dto);
    }

    private static (DateTimeOffset From, DateTimeOffset To) ResolveDateRange(
        GetFinancialDashboardQuery query,
        DateTimeOffset utcNow)
    {
        if (query.Preset == "custom")
        {
            return (query.From!.Value.ToUniversalTime(), query.To!.Value.ToUniversalTime());
        }

        var localNow = utcNow.ToOffset(AppointmentSchedule.ClinicOffset);
        var localToday = DateOnly.FromDateTime(localNow.DateTime);

        var (fromLocal, toLocal) = query.Preset switch
        {
            "today" => (localToday, localToday),
            "last7days" => (localToday.AddDays(-6), localToday),
            "thisMonth" => (new DateOnly(localToday.Year, localToday.Month, 1), localToday),
            "lastMonth" => GetLastMonthRange(localToday),
            "thisYear" => (new DateOnly(localToday.Year, 1, 1), localToday),
            _ => (new DateOnly(localToday.Year, localToday.Month, 1), localToday)
        };

        var fromUtc = new DateTimeOffset(fromLocal.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime();
        var toUtc = new DateTimeOffset(toLocal.AddDays(1).ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime().AddTicks(-1);
        return (fromUtc, toUtc);
    }

    private static (DateOnly From, DateOnly To) GetLastMonthRange(DateOnly localToday)
    {
        var firstOfThisMonth = new DateOnly(localToday.Year, localToday.Month, 1);
        var firstOfLastMonth = firstOfThisMonth.AddMonths(-1);
        return (firstOfLastMonth, firstOfThisMonth.AddDays(-1));
    }

    private static decimal? ComputeChangePercent(decimal current, decimal previous)
    {
        if (previous == 0m)
            return current == 0m ? 0m : null;

        return Math.Round((current - previous) / Math.Abs(previous) * 100m, 1);
    }

    private static IReadOnlyList<FinancialChartDataPoint> BuildChartData(
        DateTimeOffset fromUtc,
        DateTimeOffset toUtc,
        IReadOnlyList<(DateTimeOffset PaidAt, decimal Amount)> payments,
        IReadOnlyList<Expense> expenses)
    {
        var fromLocalDate = DateOnly.FromDateTime(fromUtc.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        var toLocalDate = DateOnly.FromDateTime(toUtc.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        var totalDays = toLocalDate.DayNumber - fromLocalDate.DayNumber + 1;
        var byMonth = totalDays > 62;

        static string ToKey(DateTimeOffset timestamp, bool monthly)
        {
            var local = timestamp.ToOffset(AppointmentSchedule.ClinicOffset);
            return monthly ? local.ToString("yyyy-MM") : local.ToString("yyyy-MM-dd");
        }

        var revenueByKey = payments
            .GroupBy(p => ToKey(p.PaidAt, byMonth))
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

        var expensesByKey = expenses
            .GroupBy(e => ToKey(e.ExpenseDate, byMonth))
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

        var keys = new List<string>();
        if (byMonth)
        {
            var cursor = new DateOnly(fromLocalDate.Year, fromLocalDate.Month, 1);
            var endMonth = new DateOnly(toLocalDate.Year, toLocalDate.Month, 1);
            while (cursor <= endMonth)
            {
                keys.Add(cursor.ToString("yyyy-MM"));
                cursor = cursor.AddMonths(1);
            }
        }
        else
        {
            var cursor = fromLocalDate;
            while (cursor <= toLocalDate)
            {
                keys.Add(cursor.ToString("yyyy-MM-dd"));
                cursor = cursor.AddDays(1);
            }
        }

        return keys.Select(key =>
        {
            var rev = revenueByKey.GetValueOrDefault(key, 0m);
            var exp = expensesByKey.GetValueOrDefault(key, 0m);
            return new FinancialChartDataPoint(key, rev, exp, rev - exp);
        }).ToList();
    }
}
