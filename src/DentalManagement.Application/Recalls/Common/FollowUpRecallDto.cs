using DentalManagement.Domain.Recalls;

namespace DentalManagement.Application.Recalls.Common;

public sealed record FollowUpRecallDto(
    Guid Id,
    Guid ClinicId,
    Guid PatientId,
    string PatientCode,
    string PatientName,
    string? PatientPhone,
    Guid? DoctorId,
    Guid TreatmentPlanId,
    Guid TreatmentStepId,
    string ProcedureName,
    DateTimeOffset CompletedAt,
    DateTimeOffset DueDate,
    int IntervalDays,
    FollowUpRecallStatus Status,
    string? CallNotes,
    DateTimeOffset? LastCalledAt,
    Guid? BookedAppointmentId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);
