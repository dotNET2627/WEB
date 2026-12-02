using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed record PatientOtpChallengeDocument(
    [property: BsonId] string PhoneHash,
    string ChallengeHash,
    string? LinkSessionHash,
    DateTime WindowStartsAt,
    int RequestCount,
    DateTime RequestedAt,
    DateTime ExpiresAt,
    DateTime RetainUntil,
    DateTime? DeliverAt,
    int DeliveryAttempts,
    int Guesses,
    bool Consumed);
