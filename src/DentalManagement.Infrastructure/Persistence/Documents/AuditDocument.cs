using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class AuditDocument : MongoDocument
{
    [BsonElement("actorId")] public Guid ActorId { get; init; }
    [BsonElement("ipAddress")] public string? IpAddress { get; init; }
    [BsonElement("operation")] public string Operation { get; init; } = string.Empty;
    [BsonElement("entity")] public string Entity { get; init; } = string.Empty;
    [BsonElement("entityId")] public Guid? EntityId { get; init; }
    [BsonElement("entityName"), BsonIgnoreIfNull] public string? EntityName { get; init; }
    [BsonElement("clinicId")] public Guid? ClinicId { get; init; }
    [BsonElement("reason")] public string? Reason { get; init; }
    [BsonElement("before")] public string? Before { get; init; }
    [BsonElement("after")] public string? After { get; init; }
}
