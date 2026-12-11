using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Notifications.MarkAsRead;

public sealed class MarkNotificationAsReadHandler(
    INotificationRepository notificationRepository) : ICommandHandler<MarkNotificationAsReadCommand, Result<bool>>
{
    public async Task<Result<bool>> Handle(MarkNotificationAsReadCommand command, CancellationToken cancellationToken)
    {
        var notification = await notificationRepository.GetByIdAsync(command.NotificationId, cancellationToken);
        if (notification is null || notification.ClinicId != command.ClinicId)
        {
            return Result<bool>.Failure(new Error("notification.not_found", "Không tìm thấy thông báo."));
        }

        notification.MarkAsRead(DateTimeOffset.UtcNow);
        await notificationRepository.ReplaceAsync(notification, cancellationToken);

        return Result<bool>.Success(true);
    }
}
