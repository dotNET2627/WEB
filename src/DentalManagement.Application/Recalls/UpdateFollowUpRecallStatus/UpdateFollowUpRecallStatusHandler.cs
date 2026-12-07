using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Recalls.UpdateFollowUpRecallStatus;

public sealed class UpdateFollowUpRecallStatusHandler(
    IFollowUpRecallRepository recallRepository) : ICommandHandler<UpdateFollowUpRecallStatusCommand, Result<bool>>
{
    public async Task<Result<bool>> Handle(UpdateFollowUpRecallStatusCommand command, CancellationToken cancellationToken)
    {
        var recall = await recallRepository.GetByIdAsync(command.RecallId, cancellationToken);
        if (recall is null || recall.ClinicId != command.ClinicId)
        {
            return Result<bool>.Failure(new Error("recall.not_found", "Không tìm thấy lịch nhắc tái khám."));
        }

        recall.UpdateStatus(command.Status, command.CallNotes, DateTimeOffset.UtcNow, command.BookedAppointmentId);
        await recallRepository.ReplaceAsync(recall, cancellationToken);

        return Result<bool>.Success(true);
    }
}
