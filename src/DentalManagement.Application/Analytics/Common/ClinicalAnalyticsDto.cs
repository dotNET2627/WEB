namespace DentalManagement.Application.Analytics.Common;

public sealed record TopProcedureStatDto(
    string ProcedureName,
    int Count,
    decimal TotalEstimatedRevenue);

public sealed record ClinicalAnalyticsDto(
    int TotalPlans,
    int CompletedPlans,
    int InProgressPlans,
    int PausedPlans,
    int CancelledPlans,
    double CompletionRatePercent,
    int TotalProcedures,
    IReadOnlyList<TopProcedureStatDto> TopProcedures);
