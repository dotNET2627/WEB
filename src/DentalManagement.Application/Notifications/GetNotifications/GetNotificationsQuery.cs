using DentalManagement.Application.Common;
using DentalManagement.Application.Notifications.Common;

namespace DentalManagement.Application.Notifications.GetNotifications;

public sealed record GetNotificationsQuery(
    Guid ClinicId,
    Guid? UserId,
    int Limit = 20) : IQuery<Result<NotificationListDto>>;
