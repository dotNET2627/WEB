using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Domain.Notifications;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using DentalManagement.Infrastructure.Persistence.Mongo;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoNotificationRepository(MongoDbContext context) : INotificationRepository
{
    private readonly IMongoCollection<NotificationDocument> _collection =
        context.GetCollection<NotificationDocument>("notifications");

    public async Task<Notification?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var doc = await _collection.Find(x => x.Id == id).FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : NotificationDocumentMapper.ToDomain(doc);
    }

    public async Task<IReadOnlyList<Notification>> GetLatestByClinicAsync(
        Guid clinicId,
        Guid? userId,
        int limit,
        CancellationToken cancellationToken)
    {
        var filter = BuildScopeFilter(clinicId, userId);

        var docs = await _collection
            .Find(filter)
            .SortByDescending(x => x.CreatedAt)
            .Limit(limit)
            .ToListAsync(cancellationToken);

        return docs.Select(NotificationDocumentMapper.ToDomain).ToList();
    }

    public async Task<int> GetUnreadCountAsync(Guid clinicId, Guid? userId, CancellationToken cancellationToken)
    {
        var builder = Builders<NotificationDocument>.Filter;
        var filter = BuildScopeFilter(clinicId, userId) & builder.Eq(x => x.IsRead, false);

        var count = await _collection.CountDocumentsAsync(filter, cancellationToken: cancellationToken);
        return (int)count;
    }

    public async Task AddAsync(Notification notification, CancellationToken cancellationToken)
    {
        var doc = NotificationDocumentMapper.ToDocument(notification);
        await _collection.InsertOneAsync(doc, cancellationToken: cancellationToken);
    }

    public async Task ReplaceAsync(Notification notification, CancellationToken cancellationToken)
    {
        var doc = NotificationDocumentMapper.ToDocument(notification);
        await _collection.ReplaceOneAsync(x => x.Id == notification.Id, doc, cancellationToken: cancellationToken);
    }

    public async Task MarkAllAsReadAsync(Guid clinicId, Guid? userId, DateTimeOffset readAt, CancellationToken cancellationToken)
    {
        var builder = Builders<NotificationDocument>.Filter;
        var filter = BuildScopeFilter(clinicId, userId) & builder.Eq(x => x.IsRead, false);

        var update = Builders<NotificationDocument>.Update
            .Set(x => x.IsRead, true)
            .Set(x => x.ReadAt, readAt)
            .Set(x => x.UpdatedAt, readAt);

        await _collection.UpdateManyAsync(filter, update, cancellationToken: cancellationToken);
    }

    private static FilterDefinition<NotificationDocument> BuildScopeFilter(Guid clinicId, Guid? userId)
    {
        var builder = Builders<NotificationDocument>.Filter;
        var clinicFilter = builder.Eq(x => x.ClinicId, clinicId);

        if (!userId.HasValue)
        {
            return clinicFilter & builder.Eq(x => x.RecipientUserId, null);
        }

        var recipientFilter = builder.Or(
            builder.Eq(x => x.RecipientUserId, null),
            builder.Eq(x => x.RecipientUserId, userId.Value));

        return clinicFilter & recipientFilter;
    }
}
