using DentalManagement.Domain.Notifications;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface INotificationRepository
{
    Task<Notification?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<Notification>> GetLatestByClinicAsync(
        Guid clinicId,
        Guid? userId,
        int limit,
        CancellationToken cancellationToken);
    Task<int> GetUnreadCountAsync(Guid clinicId, Guid? userId, CancellationToken cancellationToken);
    Task AddAsync(Notification notification, CancellationToken cancellationToken);
    Task ReplaceAsync(Notification notification, CancellationToken cancellationToken);
    Task MarkAllAsReadAsync(Guid clinicId, Guid? userId, DateTimeOffset readAt, CancellationToken cancellationToken);
}
