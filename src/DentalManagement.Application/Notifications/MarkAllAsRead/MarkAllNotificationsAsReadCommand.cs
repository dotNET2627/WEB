namespace DentalManagement.Application.Notifications.MarkAllAsRead;

public sealed record MarkAllNotificationsAsReadCommand(
    Guid ClinicId,
    Guid? UserId);
