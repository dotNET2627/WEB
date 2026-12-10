using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Notifications;

/// <summary>
/// Đại diện cho một thông báo trong ứng dụng (In-App Notification).
/// </summary>
public sealed class Notification : AuditableEntity
{
    public Notification(
        Guid id,
        Guid clinicId,
        NotificationType type,
        string title,
        string message,
        string? linkUrl = null,
        Guid? recipientUserId = null)
        : base(id)
    {
        if (clinicId == Guid.Empty)
        {
            throw new ArgumentException("ClinicId không được để trống.", nameof(clinicId));
        }

        if (string.IsNullOrWhiteSpace(title))
        {
            throw new ArgumentException("Tiêu đề thông báo không được để trống.", nameof(title));
        }

        if (string.IsNullOrWhiteSpace(message))
        {
            throw new ArgumentException("Nội dung thông báo không được để trống.", nameof(message));
        }

        ClinicId = clinicId;
        RecipientUserId = recipientUserId;
        Type = type;
        Title = title.Trim();
        Message = message.Trim();
        LinkUrl = linkUrl?.Trim();
        IsRead = false;
    }

    public Guid ClinicId { get; private set; }
    public Guid? RecipientUserId { get; private set; }
    public NotificationType Type { get; private set; }
    public string Title { get; private set; }
    public string Message { get; private set; }
    public string? LinkUrl { get; private set; }
    public bool IsRead { get; private set; }
    public DateTimeOffset? ReadAt { get; private set; }

    public void MarkAsRead(DateTimeOffset readAt)
    {
        if (IsRead)
        {
            return;
        }

        IsRead = true;
        ReadAt = readAt;
        Touch();
    }

    public static Notification Rehydrate(
        Guid id,
        Guid clinicId,
        Guid? recipientUserId,
        NotificationType type,
        string title,
        string message,
        string? linkUrl,
        bool isRead,
        DateTimeOffset? readAt,
        DateTimeOffset createdAt,
        DateTimeOffset updatedAt)
    {
        var notification = new Notification(
            id,
            clinicId,
            type,
            title,
            message,
            linkUrl,
            recipientUserId)
        {
            IsRead = isRead,
            ReadAt = readAt
        };

        notification.SetAuditDates(createdAt, updatedAt);
        return notification;
    }
}
