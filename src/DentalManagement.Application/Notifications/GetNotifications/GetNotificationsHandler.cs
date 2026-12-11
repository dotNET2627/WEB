using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Notifications.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Notifications.GetNotifications;

public sealed class GetNotificationsHandler(
    INotificationRepository notificationRepository) : IQueryHandler<GetNotificationsQuery, Result<NotificationListDto>>
{
    public async Task<Result<NotificationListDto>> Handle(GetNotificationsQuery query, CancellationToken cancellationToken)
    {
        var limit = Math.Clamp(query.Limit, 1, 50);
        var items = await notificationRepository.GetLatestByClinicAsync(query.ClinicId, query.UserId, limit, cancellationToken);
        var unreadCount = await notificationRepository.GetUnreadCountAsync(query.ClinicId, query.UserId, cancellationToken);

        var dtos = items.Select(n => new NotificationDto(
            n.Id,
            n.ClinicId,
            n.RecipientUserId,
            n.Type,
            n.Title,
            n.Message,
            n.LinkUrl,
            n.IsRead,
            n.ReadAt,
            n.CreatedAt)).ToList();

        return Result<NotificationListDto>.Success(new NotificationListDto(dtos, unreadCount));
    }
}
