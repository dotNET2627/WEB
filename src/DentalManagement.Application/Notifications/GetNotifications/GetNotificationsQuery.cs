namespace DentalManagement.Application.Notifications.GetNotifications;

public sealed record GetNotificationsQuery(
    Guid ClinicId,
    Guid? UserId,
    int Limit = 20);
