using DentalManagement.Application.Common;
using FluentValidation;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Recalls;

namespace DentalManagement.Application.Recalls.UpdateFollowUpRecallStatus;

public sealed record UpdateFollowUpRecallStatusCommand(
    Guid ClinicId,
    Guid RecallId,
    FollowUpRecallStatus Status,
    string? CallNotes,
    Guid? BookedAppointmentId = null) : ICommand;

public interface ICommand;

public sealed class UpdateFollowUpRecallStatusCommandValidator : AbstractValidator<UpdateFollowUpRecallStatusCommand>
{
    public UpdateFollowUpRecallStatusCommandValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty();
        RuleFor(x => x.RecallId).NotEmpty();
    }
}