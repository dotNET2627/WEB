using DentalManagement.Application.Common;

namespace DentalManagement.Application.Notifications.MarkAsRead;

public sealed record MarkNotificationAsReadCommand(
    Guid ClinicId,
    Guid NotificationId) : ICommand<Result<bool>>;
