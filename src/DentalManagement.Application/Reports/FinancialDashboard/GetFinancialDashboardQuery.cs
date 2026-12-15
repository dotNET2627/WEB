using DentalManagement.Application.Common;

namespace DentalManagement.Application.Reports.FinancialDashboard;

public sealed record GetFinancialDashboardQuery(
    Guid ClinicId,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    string Preset = "thisMonth");  // today, last7days, thisMonth, lastMonth, thisYear, custom