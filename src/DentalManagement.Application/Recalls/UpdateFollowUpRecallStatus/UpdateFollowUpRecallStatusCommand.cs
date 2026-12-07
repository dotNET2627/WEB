using DentalManagement.Application.Common;
using DentalManagement.Domain.Recalls;

namespace DentalManagement.Application.Recalls.UpdateFollowUpRecallStatus;

public sealed record UpdateFollowUpRecallStatusCommand(
    Guid ClinicId,
    Guid RecallId,
    FollowUpRecallStatus Status,
    string? CallNotes,
    Guid? BookedAppointmentId = null) : ICommand<Result<bool>>;
