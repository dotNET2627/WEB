namespace DentalManagement.Application.Reports.DoctorRevenue;

public sealed record DoctorRevenueSummaryDto(
    int TotalCompletedTreatments,
    decimal TotalCompletedValue,
    decimal TotalInvoiced,
    decimal TotalCollected,
    decimal TotalRefunded,
    int UnattributedTreatmentCount,
    decimal UnattributedCompletedValue,
    decimal UnattributedInvoiced,
    decimal UnattributedCollected,
    decimal UnattributedRefunded,
    int DataIntegrityWarningsCount);

public sealed record DoctorRevenueItemDto(
    Guid DoctorId,
    string DoctorName,
    string? Specialty,
    int TreatmentCount,
    decimal CompletedTreatmentValue,
    decimal InvoicedAmount,
    decimal CollectedAmount,
    decimal RefundAmount);

public sealed record DoctorRevenueChartPointDto(
    string DateKey,
    decimal InvoicedAmount,
    decimal CollectedAmount);

public sealed record DoctorRevenueReportDto(
    Guid ClinicId,
    DateTimeOffset From,
    DateTimeOffset To,
    string Preset,
    Guid? DoctorId,
    DoctorRevenueSummaryDto Summary,
    IReadOnlyList<DoctorRevenueItemDto> Doctors,
    IReadOnlyList<DoctorRevenueChartPointDto> ChartData);
