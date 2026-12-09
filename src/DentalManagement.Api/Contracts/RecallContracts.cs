using DentalManagement.Domain.Recalls;

namespace DentalManagement.Api.Contracts;

public sealed record GenerateFollowUpRecallRequest(
    Guid TreatmentStepId,
    int IntervalDays = 180);

public sealed record UpdateFollowUpRecallStatusRequest(
    FollowUpRecallStatus Status,
    string? CallNotes,
    Guid? BookedAppointmentId = null);
