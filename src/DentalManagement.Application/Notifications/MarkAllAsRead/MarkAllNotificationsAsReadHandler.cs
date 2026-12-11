using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Notifications.MarkAllAsRead;

public sealed class MarkAllNotificationsAsReadHandler(
    INotificationRepository notificationRepository) : ICommandHandler<MarkAllNotificationsAsReadCommand, Result<bool>>
{
    public async Task<Result<bool>> Handle(MarkAllNotificationsAsReadCommand command, CancellationToken cancellationToken)
    {
        await notificationRepository.MarkAllAsReadAsync(
            command.ClinicId,
            command.UserId,
            DateTimeOffset.UtcNow,
            cancellationToken);

        return Result<bool>.Success(true);
    }
}
