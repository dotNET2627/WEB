using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class NotificationDocument : MongoDocument
{
    [BsonElement("clinicId")]
    public Guid ClinicId { get; init; }

    [BsonElement("recipientUserId")]
    public Guid? RecipientUserId { get; init; }

    [BsonElement("type")]
    public string Type { get; init; } = string.Empty;

    [BsonElement("title")]
    public string Title { get; init; } = string.Empty;

    [BsonElement("message")]
    public string Message { get; init; } = string.Empty;

    [BsonElement("linkUrl")]
    public string? LinkUrl { get; init; }

    [BsonElement("isRead")]
    public bool IsRead { get; init; }

    [BsonElement("readAt")]
    public DateTimeOffset? ReadAt { get; init; }
}
