namespace DentalManagement.Application.Reports.FinancialDashboard;

public sealed record FinancialChartDataPoint(
    string DateKey,
    decimal Revenue,
    decimal Expenses,
    decimal NetCashFlow);

public sealed record ExpenseCategoryBreakdownDto(
    string Category,
    decimal Amount,
    decimal Percentage);

public sealed record FinancialDashboardDto(
    Guid ClinicId,
    DateTimeOffset From,
    DateTimeOffset To,
    string Preset,
    
    // KPI Overview
    decimal InvoicedRevenue,
    decimal CollectedRevenue,
    decimal TotalExpenses,
    decimal NetCashFlow,
    decimal OutstandingDebt,
    decimal CollectionRate,
    int TotalTransactionsCount,
    int InvoicesCount,
    int PaidInFullCount,
    int PartiallyPaidCount,
    int UnpaidCount,
    int ActiveExpensesCount,

    // Previous Period Comparison (%)
    decimal? CollectedRevenueChangePercent,
    decimal? TotalExpensesChangePercent,
    decimal? NetCashFlowChangePercent,

    // Charts & Breakdowns
    IReadOnlyList<FinancialChartDataPoint> ChartData,
    IReadOnlyList<ExpenseCategoryBreakdownDto> ExpenseBreakdown,
    IReadOnlyList<DentalManagement.Application.Invoices.Reports.GetFinancialReport.FinancialPaymentTransactionDto> Transactions,
    IReadOnlyList<DentalManagement.Application.Invoices.Reports.GetFinancialReport.PatientDebtSummaryDto> Debtors);