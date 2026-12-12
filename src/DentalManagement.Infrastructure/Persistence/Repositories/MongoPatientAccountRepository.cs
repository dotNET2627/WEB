using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientAccountRepository(MongoDatabaseContext database, MongoSessionAccessor sessions)
    : IPatientAccountRepository, IPatientCredentialRepository
{
    public async Task<bool> CreateAsync(PatientCredential credential, string fullName, DateTimeOffset now, CancellationToken ct)
    {
        try
        {
            await database.PatientAccounts.InsertOneAsync(new PatientAccountDocument
            {
                SubjectHash = credential.SubjectHash, Provider = PatientIdentityProvider.Email,
                PasswordHash = credential.PasswordHash, FullName = fullName, CreatedAt = now.UtcDateTime
            }, cancellationToken: ct);
            return true;
        }
        catch (MongoWriteException ex) when (ex.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            return false;
        }
    }

    public async Task<PatientCredential?> FindAsync(string subjectHash, CancellationToken ct)
    {
        var doc = await database.PatientAccounts.Find(doc => doc.SubjectHash == subjectHash && doc.Provider == PatientIdentityProvider.Email)
            .FirstOrDefaultAsync(ct);
        return doc?.PasswordHash is { } hash ? new(doc.SubjectHash, hash) : null;
    }

    private static UpdateDefinitionBuilder<PatientAccountDocument> Update => Builders<PatientAccountDocument>.Update;

    public async Task<bool> StartSessionAsync(PatientAccountIdentity account, string sessionHash, DateTimeOffset expiresAt,
        DateTimeOffset now, bool create, CancellationToken ct)
    {
        var filter = Builders<PatientAccountDocument>.Filter.Eq(doc => doc.SubjectHash, account.SubjectHash);
        var update = Update.Set(doc => doc.SessionHash, sessionHash)
            .Set(doc => doc.SessionExpiresAt, expiresAt.UtcDateTime)
            .SetOnInsert(doc => doc.Provider, account.Provider)
            .SetOnInsert(doc => doc.CreatedAt, now.UtcDateTime);
        try
        {
            var result = await database.PatientAccounts.UpdateOneAsync(filter, update, new UpdateOptions { IsUpsert = create }, ct);
            return result.MatchedCount > 0 || result.UpsertedId is not null;
        }
        catch (MongoWriteException ex) when (create && ex.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            var result = await database.PatientAccounts.UpdateOneAsync(filter, update, cancellationToken: ct);
            return result.MatchedCount > 0;
        }
    }

    public async Task<PatientAccountIdentity?> FindSessionAsync(string sessionHash, DateTimeOffset now, CancellationToken ct)
    {
        var filter = Builders<PatientAccountDocument>.Filter.Where(doc => doc.SessionHash == sessionHash && doc.SessionExpiresAt > now.UtcDateTime);
        var query = sessions.Current is { } session ? database.PatientAccounts.Find(session, filter) : database.PatientAccounts.Find(filter);
        var account = await query.FirstOrDefaultAsync(ct);
        return account is null ? null : new(account.Provider, account.SubjectHash);
    }

    public async Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct)
    {
        var filter = Builders<PatientAccountDocument>.Filter.Eq(doc => doc.SubjectHash, account.SubjectHash);
        var query = sessions.Current is { } session ? database.PatientAccounts.Find(session, filter) : database.PatientAccounts.Find(filter);
        var doc = await query.FirstOrDefaultAsync(ct);
        return string.IsNullOrWhiteSpace(doc?.FullName) ? null : doc.FullName;
    }

    public async Task<bool> TryBeginOnboardingAsync(PatientAccountIdentity account, DateTimeOffset now, TimeSpan lease,
        CancellationToken ct)
    {
        var builders = Builders<PatientAccountDocument>.Filter;
        var filter = builders.Eq(doc => doc.SubjectHash, account.SubjectHash) &
                     (builders.Eq(doc => doc.OnboardingClaimAt, null) |
                      builders.Lt(doc => doc.OnboardingClaimAt, now.Subtract(lease).UtcDateTime));
        var update = Update.Set(doc => doc.OnboardingClaimAt, now.UtcDateTime);
        var result = sessions.Current is { } session
            ? await database.PatientAccounts.UpdateOneAsync(session, filter, update, cancellationToken: ct)
            : await database.PatientAccounts.UpdateOneAsync(filter, update, cancellationToken: ct);
        return result.ModifiedCount == 1;
    }

    public Task RevokeSessionAsync(string sessionHash, CancellationToken ct) =>
        database.PatientAccounts.UpdateOneAsync(doc => doc.SessionHash == sessionHash,
            Update.Unset(doc => doc.SessionHash).Unset(doc => doc.SessionExpiresAt), cancellationToken: ct);
}
