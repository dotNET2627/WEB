using DentalManagement.Domain.Notifications;
using DentalManagement.Infrastructure.Persistence.Documents;

namespace DentalManagement.Infrastructure.Persistence.Mappings;

internal static class NotificationDocumentMapper
{
    public static NotificationDocument ToDocument(Notification notification) => new()
    {
        Id = notification.Id,
        ClinicId = notification.ClinicId,
        RecipientUserId = notification.RecipientUserId,
        Type = notification.Type.ToString(),
        Title = notification.Title,
        Message = notification.Message,
        LinkUrl = notification.LinkUrl,
        IsRead = notification.IsRead,
        ReadAt = notification.ReadAt,
        CreatedAt = notification.CreatedAt,
        UpdatedAt = notification.UpdatedAt
    };

    public static Notification ToDomain(NotificationDocument doc)
    {
        var type = Enum.TryParse<NotificationType>(doc.Type, out var parsedType)
            ? parsedType
            : NotificationType.General;

        return Notification.Rehydrate(
            doc.Id,
            doc.ClinicId,
            doc.RecipientUserId,
            type,
            doc.Title,
            doc.Message,
            doc.LinkUrl,
            doc.IsRead,
            doc.ReadAt,
            doc.CreatedAt,
            doc.UpdatedAt);
    }
}
