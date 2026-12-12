using DentalManagement.Application.Abstractions.Persistence;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class PatientAccountDocument
{
    [BsonId] public required string SubjectHash { get; init; }
    [BsonElement("provider"), BsonRepresentation(BsonType.String)] public PatientIdentityProvider Provider { get; init; }
    [BsonElement("fullName")] public string? FullName { get; init; }
    [BsonElement("passwordHash")] public string? PasswordHash { get; init; }
    [BsonElement("createdAt")] public DateTime CreatedAt { get; init; }
    [BsonElement("sessionHash")] public string? SessionHash { get; init; }
    [BsonElement("sessionExpiresAt")] public DateTime? SessionExpiresAt { get; init; }
    [BsonElement("onboardingClaimAt")] public DateTime? OnboardingClaimAt { get; init; }
}
