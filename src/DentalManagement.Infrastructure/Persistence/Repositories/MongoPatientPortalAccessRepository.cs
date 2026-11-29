using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientPortalAccessRepository(MongoDatabaseContext database, MongoSessionAccessor sessions)
    : IPatientPortalAccessRepository
{
    private static FilterDefinitionBuilder<PatientPortalAccessDocument> Filter => Builders<PatientPortalAccessDocument>.Filter;
    private static UpdateDefinitionBuilder<PatientPortalAccessDocument> Update => Builders<PatientPortalAccessDocument>.Update;

    public async Task<PatientPortalAccessState?> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        var doc = await database.PatientPortalAccess.Find(ForPatient(identity)).FirstOrDefaultAsync(ct);
        return doc is null ? null : new(doc.InviteExpiresAt, doc.SessionExpiresAt,
            doc.GoogleSubjectHash is not null, doc.OtpPhoneHash is not null);
    }

    public Task IssueAsync(PatientPortalIdentity identity, string inviteHash, DateTimeOffset expiresAt, CancellationToken ct) =>
        database.PatientPortalAccess.ReplaceOneAsync(Session(), ForPatient(identity), new PatientPortalAccessDocument
        {
            PatientId = identity.PatientId,
            ClinicId = identity.ClinicId,
            InviteHash = inviteHash,
            InviteExpiresAt = expiresAt.UtcDateTime
        }, new ReplaceOptions { IsUpsert = true }, ct);

    public Task RevokeAsync(PatientPortalIdentity identity, CancellationToken ct) =>
        database.PatientPortalAccess.DeleteOneAsync(Session(), ForPatient(identity), cancellationToken: ct);

    public async Task<PatientPortalIdentity?> RedeemAsync(string inviteHash, DateTimeOffset now, string sessionHash,
        DateTimeOffset sessionExpiresAt, DateTimeOffset? googleLinkUntil, DateTimeOffset? otpLinkUntil, CancellationToken ct)
    {
        var filter = Filter.Eq(doc => doc.InviteHash, inviteHash) & Filter.Gt(doc => doc.InviteExpiresAt, now.UtcDateTime);
        var update = Update.Unset(doc => doc.InviteHash).Unset(doc => doc.InviteExpiresAt)
            .Set(doc => doc.SessionHash, sessionHash).Set(doc => doc.SessionExpiresAt, sessionExpiresAt.UtcDateTime)
            .Set(doc => doc.GoogleLinkUntil, googleLinkUntil?.UtcDateTime)
            .Set(doc => doc.OtpLinkUntil, otpLinkUntil?.UtcDateTime).Unset(doc => doc.OtpSession);
        return Identity(await database.PatientPortalAccess.FindOneAndUpdateAsync(filter, update, cancellationToken: ct));
    }

    public async Task<bool> LinkGoogleAsync(PatientPortalIdentity identity, string sessionHash, string subjectHash,
        DateTimeOffset now, CancellationToken ct)
    {
        var filter = ForPatient(identity) & Filter.Eq(doc => doc.SessionHash, sessionHash) &
            Filter.Gt(doc => doc.SessionExpiresAt, now.UtcDateTime) & Filter.Gt(doc => doc.GoogleLinkUntil, now.UtcDateTime) &
            Filter.Eq(doc => doc.GoogleSubjectHash, null);
        var update = Update.Set(doc => doc.GoogleSubjectHash, subjectHash).Unset(doc => doc.GoogleLinkUntil);
        try
        {
            var result = await database.PatientPortalAccess.UpdateOneAsync(Session(), filter, update, cancellationToken: ct);
            return result.ModifiedCount == 1;
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(exception);
        }
    }

    public async Task<PatientPortalIdentity?> StartGoogleSessionAsync(string subjectHash, string sessionHash,
        DateTimeOffset expiresAt, CancellationToken ct)
    {
        var update = Update.Set(doc => doc.SessionHash, sessionHash).Set(doc => doc.SessionExpiresAt, expiresAt.UtcDateTime)
            .Unset(doc => doc.GoogleLinkUntil).Unset(doc => doc.OtpLinkUntil).Unset(doc => doc.OtpSession);
        return Identity(await database.PatientPortalAccess.FindOneAndUpdateAsync(
            Filter.Eq(doc => doc.GoogleSubjectHash, subjectHash), update, cancellationToken: ct));
    }

    public Task StoreGoogleChallengeAsync(string nonceHash, DateTimeOffset expiresAt, CancellationToken ct) =>
        database.PatientPortalGoogleChallenges.InsertOneAsync(
            new() { NonceHash = nonceHash, ExpiresAt = expiresAt.UtcDateTime }, cancellationToken: ct);

    public async Task<bool> ConsumeGoogleChallengeAsync(string nonceHash, DateTimeOffset now, CancellationToken ct)
    {
        var result = await database.PatientPortalGoogleChallenges.DeleteOneAsync(
            doc => doc.NonceHash == nonceHash && doc.ExpiresAt > now.UtcDateTime, ct);
        return result.DeletedCount == 1;
    }

    public async Task<PatientPortalIdentity?> FindSessionAsync(string sessionHash, DateTimeOffset now, CancellationToken ct) =>
        Identity(await database.PatientPortalAccess.Find(Filter.Eq(doc => doc.SessionHash, sessionHash) &
            Filter.Gt(doc => doc.SessionExpiresAt, now.UtcDateTime)).FirstOrDefaultAsync(ct));

    public Task RevokeSessionAsync(string sessionHash, CancellationToken ct) =>
        database.PatientPortalAccess.UpdateOneAsync(Filter.Eq(doc => doc.SessionHash, sessionHash),
            Update.Unset(doc => doc.SessionHash).Unset(doc => doc.SessionExpiresAt)
                .Unset(doc => doc.GoogleLinkUntil).Unset(doc => doc.OtpLinkUntil).Unset(doc => doc.OtpSession), cancellationToken: ct);

    public async Task<PatientPortalIdentity?> FindOtpCandidateAsync(string sessionHash, DateTimeOffset now, CancellationToken ct) =>
        Identity(await Find(OtpCandidate(sessionHash, now)).FirstOrDefaultAsync(ct));

    public async Task<PatientPortalIdentity?> FindOtpOwnerAsync(string phoneHash, CancellationToken ct) =>
        Identity(await Find(Filter.Eq(doc => doc.OtpPhoneHash, phoneHash)).FirstOrDefaultAsync(ct));

    public async Task<bool> LinkOtpAsync(PatientPortalIdentity identity, string sessionHash, string phoneHash,
        DateTimeOffset now, CancellationToken ct)
    {
        try
        {
            var result = await database.PatientPortalAccess.UpdateOneAsync(Session(), ForPatient(identity) & OtpCandidate(sessionHash, now),
                Update.Set(doc => doc.OtpPhoneHash, phoneHash).Unset(doc => doc.OtpLinkUntil), cancellationToken: ct);
            return result.ModifiedCount == 1;
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(exception);
        }
    }

    public async Task<bool> StartOtpSessionAsync(PatientPortalIdentity identity, string phoneHash, string sessionHash,
        DateTimeOffset expiresAt, CancellationToken ct)
    {
        var result = await database.PatientPortalAccess.UpdateOneAsync(Session(),
            ForPatient(identity) & Filter.Eq(doc => doc.OtpPhoneHash, phoneHash),
            Update.Set(doc => doc.SessionHash, sessionHash).Set(doc => doc.SessionExpiresAt, expiresAt.UtcDateTime)
                .Set(doc => doc.OtpSession, true).Unset(doc => doc.OtpLinkUntil).Unset(doc => doc.GoogleLinkUntil), cancellationToken: ct);
        return result.ModifiedCount == 1;
    }

    public async Task ClearOtpContactAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        await database.PatientPortalAccess.UpdateOneAsync(Session(),
            ForPatient(identity) & Filter.Eq(doc => doc.OtpSession, true),
            Update.Unset(doc => doc.SessionHash).Unset(doc => doc.SessionExpiresAt).Unset(doc => doc.OtpSession), cancellationToken: ct);
        await database.PatientPortalAccess.UpdateOneAsync(Session(), ForPatient(identity),
            Update.Unset(doc => doc.OtpPhoneHash).Unset(doc => doc.OtpLinkUntil), cancellationToken: ct);
    }

    private static FilterDefinition<PatientPortalAccessDocument> OtpCandidate(string sessionHash, DateTimeOffset now) =>
        Filter.Eq(doc => doc.SessionHash, sessionHash) & Filter.Gt(doc => doc.SessionExpiresAt, now.UtcDateTime) &
        Filter.Gt(doc => doc.OtpLinkUntil, now.UtcDateTime) & Filter.Eq(doc => doc.OtpPhoneHash, null);

    private IFindFluent<PatientPortalAccessDocument, PatientPortalAccessDocument> Find(FilterDefinition<PatientPortalAccessDocument> filter) =>
        sessions.Current is { } session ? database.PatientPortalAccess.Find(session, filter) : database.PatientPortalAccess.Find(filter);

    private static FilterDefinition<PatientPortalAccessDocument> ForPatient(PatientPortalIdentity identity) =>
        Filter.Eq(doc => doc.PatientId, identity.PatientId) & Filter.Eq(doc => doc.ClinicId, identity.ClinicId);

    private IClientSessionHandle Session() =>
        sessions.Current ?? throw new InvalidOperationException("Portal access changes require a transaction.");

    private static PatientPortalIdentity? Identity(PatientPortalAccessDocument? doc) =>
        doc is null ? null : new(doc.PatientId, doc.ClinicId);
}
