using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class PromotionRedemptionDocument : MongoDocument
{
    [BsonElement("promoId")]
    [BsonGuidRepresentation(GuidRepresentation.Standard)]
    public Guid PromoId { get; init; }

    [BsonElement("sourceType")]
    public string SourceType { get; init; } = string.Empty;

    [BsonElement("sourceId")]
    [BsonGuidRepresentation(GuidRepresentation.Standard)]
    public Guid SourceId { get; init; }

    [BsonElement("patientId")]
    [BsonGuidRepresentation(GuidRepresentation.Standard)]
    public Guid? PatientId { get; init; }

    [BsonElement("discountAmount")]
    [BsonRepresentation(BsonType.Decimal128)]
    public decimal DiscountAmount { get; init; }
}
