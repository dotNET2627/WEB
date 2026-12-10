using DentalManagement.Domain.Notifications;

namespace DentalManagement.Application.Notifications.Common;

public sealed record NotificationDto(
    Guid Id,
    Guid ClinicId,
    Guid? RecipientUserId,
    NotificationType Type,
    string Title,
    string Message,
    string? LinkUrl,
    bool IsRead,
    DateTimeOffset? ReadAt,
    DateTimeOffset CreatedAt);

public sealed record NotificationListDto(
    IReadOnlyList<NotificationDto> Items,
    int UnreadCount);
