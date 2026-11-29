using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientOtpRepository(MongoDatabaseContext database, MongoSessionAccessor sessions) : IPatientOtpRepository
{
    private static FilterDefinitionBuilder<PatientOtpChallengeDocument> Filter => Builders<PatientOtpChallengeDocument>.Filter;
    private static UpdateDefinitionBuilder<PatientOtpChallengeDocument> Update => Builders<PatientOtpChallengeDocument>.Update;

    public async Task<PatientOtpChallenge?> FindForPhoneAsync(string phoneHash, CancellationToken ct) =>
        ToDomain(await database.PatientOtpChallenges.Find(Session(), doc => doc.PhoneHash == phoneHash).FirstOrDefaultAsync(ct));

    public async Task StoreAsync(PatientOtpChallenge challenge, bool isNew, CancellationToken ct)
    {
        var doc = new PatientOtpChallengeDocument(challenge.PhoneHash, challenge.ChallengeHash, challenge.LinkSessionHash,
            challenge.WindowStartsAt.UtcDateTime, challenge.RequestCount, challenge.RequestedAt.UtcDateTime, challenge.ExpiresAt.UtcDateTime,
            challenge.RetainUntil.UtcDateTime, challenge.DeliverAt?.UtcDateTime, challenge.DeliveryAttempts, challenge.Guesses, challenge.Consumed);
        try
        {
            if (isNew) await database.PatientOtpChallenges.InsertOneAsync(Session(), doc, cancellationToken: ct);
            else await database.PatientOtpChallenges.ReplaceOneAsync(Session(), item => item.PhoneHash == doc.PhoneHash, doc, cancellationToken: ct);
        }
        catch (MongoWriteException error) when (error.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(error);
        }
    }

    public async Task<PatientOtpChallenge?> CountGuessAsync(string challengeHash, string? linkSessionHash, DateTimeOffset now, CancellationToken ct)
    {
        var filter = Active(challengeHash, now) & Filter.Eq(doc => doc.LinkSessionHash, linkSessionHash) & Filter.Lt(doc => doc.Guesses, 5);
        return ToDomain(await database.PatientOtpChallenges.FindOneAndUpdateAsync(filter, Update.Inc(doc => doc.Guesses, 1),
            new FindOneAndUpdateOptions<PatientOtpChallengeDocument> { ReturnDocument = ReturnDocument.After }, ct));
    }

    public async Task<bool> ConsumeAsync(PatientOtpChallenge challenge, DateTimeOffset now, CancellationToken ct)
    {
        var result = await database.PatientOtpChallenges.UpdateOneAsync(Session(), Active(challenge.ChallengeHash, now),
            Update.Set(doc => doc.Consumed, true).Unset(doc => doc.DeliverAt), cancellationToken: ct);
        return result.ModifiedCount == 1;
    }

    public async Task<PatientOtpChallenge?> LeaseDeliveryAsync(DateTimeOffset now, CancellationToken ct)
    {
        var filter = Filter.Lte(doc => doc.DeliverAt, now.UtcDateTime) & Filter.Gt(doc => doc.ExpiresAt, now.UtcDateTime) &
            Filter.Lt(doc => doc.DeliveryAttempts, 3) & Filter.Eq(doc => doc.Consumed, false);
        return ToDomain(await database.PatientOtpChallenges.FindOneAndUpdateAsync(filter,
            Update.Set(doc => doc.DeliverAt, now.AddSeconds(30).UtcDateTime).Inc(doc => doc.DeliveryAttempts, 1),
            new FindOneAndUpdateOptions<PatientOtpChallengeDocument>
            {
                Sort = Builders<PatientOtpChallengeDocument>.Sort.Ascending(doc => doc.DeliverAt),
                ReturnDocument = ReturnDocument.After
            }, ct));
    }

    public Task CompleteDeliveryAsync(PatientOtpChallenge challenge, CancellationToken ct) =>
        database.PatientOtpChallenges.UpdateOneAsync(
            doc => doc.ChallengeHash == challenge.ChallengeHash && doc.DeliveryAttempts == challenge.DeliveryAttempts,
            Update.Unset(doc => doc.DeliverAt), cancellationToken: ct);

    private static FilterDefinition<PatientOtpChallengeDocument> Active(string challengeHash, DateTimeOffset now) =>
        Filter.Eq(doc => doc.ChallengeHash, challengeHash) & Filter.Gt(doc => doc.ExpiresAt, now.UtcDateTime) & Filter.Eq(doc => doc.Consumed, false);

    private IClientSessionHandle Session() => sessions.Current ?? throw new InvalidOperationException("OTP requests require a transaction.");

    private static PatientOtpChallenge? ToDomain(PatientOtpChallengeDocument? doc) => doc is null ? null : new(
        doc.PhoneHash, doc.ChallengeHash, doc.LinkSessionHash, doc.WindowStartsAt, doc.RequestCount, doc.RequestedAt,
        doc.ExpiresAt, doc.RetainUntil, doc.DeliverAt, doc.DeliveryAttempts, doc.Guesses, doc.Consumed);
}
