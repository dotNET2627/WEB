namespace DentalManagement.Application.Reports.DoctorRevenue;

public sealed record GetDoctorRevenueQuery(
    Guid ClinicId,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    string Preset = "thisMonth",
    Guid? DoctorId = null,
    DateOnly? FromDate = null,
    DateOnly? ToDate = null);
