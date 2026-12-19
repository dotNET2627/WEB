using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientPortalAccessRepository(MongoDatabaseContext database, MongoSessionAccessor sessions)
    : IPatientPortalAccessRepository, IPatientAccountLock
{
    private static FilterDefinitionBuilder<PatientPortalAccessDocument> Filter => Builders<PatientPortalAccessDocument>.Filter;
    private static UpdateDefinitionBuilder<PatientPortalAccessDocument> Update => Builders<PatientPortalAccessDocument>.Update;

    public async Task<bool> ReserveLoginCodeAsync(PatientPortalIdentity identity, string? requiredApproval,
        string codeHash, DateTimeOffset now, CancellationToken ct)
    {
        var filter = ForPatient(identity);
        if (requiredApproval is not null)
            filter &= Filter.Eq(d => d.ApprovedEmailHash, requiredApproval) & Filter.Gt(d => d.EmailApprovalUntil, now.UtcDateTime);
        var current = await Find(Filter.Eq(d => d.PatientId, identity.PatientId)).FirstOrDefaultAsync(ct);
        if (current?.ClinicId is { } clinic && clinic != identity.ClinicId) return false;
        if (current?.LoginCodeSentAt > now.AddMinutes(-1).UtcDateTime) return false;
        var result = await database.PatientPortalAccess.UpdateOneAsync(Session(), filter,
            Update.Set(d => d.LoginCodeHash, codeHash).Set(d => d.LoginCodeSentAt, now.UtcDateTime),
            new UpdateOptions { IsUpsert = current is null && requiredApproval is null }, ct);
        return result.ModifiedCount == 1 || result.UpsertedId is not null;
    }

    public async Task<bool> OpenRecordSessionAsync(PatientPortalIdentity identity, string? codeHash, string sessionHash,
        DateTimeOffset now, DateTimeOffset expiresAt, CancellationToken ct)
    {
        var filter = ForPatient(identity);
        if (codeHash is not null)
            filter &= Filter.Eq(d => d.LoginCodeHash, codeHash) & Filter.Gt(d => d.LoginCodeSentAt, now.AddMinutes(-15).UtcDateTime);
        var result = await database.PatientPortalAccess.UpdateOneAsync(Session(), filter,
            Update.Set(d => d.SessionHash, sessionHash).Set(d => d.SessionExpiresAt, expiresAt.UtcDateTime)
                .Unset(d => d.LoginCodeHash).Unset(d => d.GoogleLinkUntil).Unset(d => d.OtpLinkUntil).Unset(d => d.OtpSession),
            new UpdateOptions { IsUpsert = codeHash is null }, ct);
        return result.ModifiedCount == 1 || result.UpsertedId is not null;
    }

    public async Task<PatientPortalAccessState?> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct)
    {
        var doc = await database.PatientPortalAccess.Find(ForPatient(identity)).FirstOrDefaultAsync(ct);
        return doc is null ? null : new(doc.InviteExpiresAt, doc.SessionExpiresAt,
            doc.GoogleSubjectHash is not null, doc.OtpPhoneHash is not null, doc.MicrosoftSubjectHash is not null,
            doc.EmailSubjectHash is not null, EmailApprovalUntil: doc.EmailApprovalUntil, IsLocked: doc.LockedAt is not null);
    }

    public Task<bool> IsLockedAsync(PatientPortalIdentity identity, CancellationToken ct) =>
        database.PatientPortalAccess.Find(ForPatient(identity) & Filter.Ne(doc => doc.LockedAt, null)).AnyAsync(ct);

    public async Task<bool> IsAccountLockedAsync(PatientAccountIdentity account, CancellationToken ct)
    {
        var linkFilter = Builders<PatientAccountLinkDocument>.Filter.Eq(link => link.AccountSubjectHash, account.SubjectHash);
        var query = sessions.Current is { } session
            ? database.PatientAccountLinks.Find(session, linkFilter)
            : database.PatientAccountLinks.Find(linkFilter);
        var identities = (await query.ToListAsync(ct))
            .Select(link => new PatientPortalIdentity(link.PatientId, link.ClinicId))
            .Distinct()
            .ToList();
        if (identities.Count == 0 && await FindLinkedAccountAsync(account, ct) is { } legacy)
            identities.Add(legacy);
        if (identities.Count == 0) return false;
        foreach (var identity in identities)
            if (!await IsLockedAsync(identity, ct)) return false;
        return true;
    }

    public Task SetLockedAsync(PatientPortalIdentity identity, bool locked, Guid staffId, DateTimeOffset now, CancellationToken ct)
    {
        var update = locked
            ? Update.Set(doc => doc.LockedAt, now.UtcDateTime).Set(doc => doc.LockedBy, staffId)
                .Unset(doc => doc.SessionHash).Unset(doc => doc.SessionExpiresAt).Unset(doc => doc.OtpSession)
            : Update.Unset(doc => doc.LockedAt).Unset(doc => doc.LockedBy);
        return database.PatientPortalAccess.UpdateOneAsync(Session(), ForPatient(identity), update,
            new UpdateOptions { IsUpsert = locked }, ct);
    }

    private static UpdateDefinition<PatientPortalAccessDocument> ClearApproval =>
        Update.Unset(doc => doc.ApprovedEmailHash).Unset(doc => doc.EmailApprovalUntil).Unset(doc => doc.EmailSentAt);

    public Task ApproveEmailAsync(PatientPortalIdentity identity, string emailHash, DateTimeOffset until, CancellationToken ct) =>
        database.PatientPortalAccess.UpdateOneAsync(Session(), ForPatient(identity),
            Update.Set(doc => doc.ApprovedEmailHash, emailHash).Set(doc => doc.EmailApprovalUntil, until.UtcDateTime)
                .Unset(doc => doc.EmailSentAt).Unset(doc => doc.InviteHash).Unset(doc => doc.InviteExpiresAt)
                .Unset(doc => doc.LoginCodeHash),
            new UpdateOptions { IsUpsert = true }, ct);

    public async Task<PatientPortalIdentity?> IssueEmailCodeAsync(string emailHash, string inviteHash,
        DateTimeOffset now, DateTimeOffset expiresAt, CancellationToken ct)
    {
        var approved = Filter.Eq(doc => doc.ApprovedEmailHash, emailHash)
            & Filter.Gt(doc => doc.EmailApprovalUntil, now.UtcDateTime)
            & Filter.Eq(doc => doc.LockedAt, null);
        // Do not pick an arbitrary record when two clinics approved the same mailbox.
        var matches = await Find(approved).Limit(2).ToListAsync(ct);
        if (matches.Count != 1) return null;
        var eligible = approved & Filter.Eq(doc => doc.PatientId, matches[0].PatientId)
            & (Filter.Eq(doc => doc.EmailSentAt, null) | Filter.Lte(doc => doc.EmailSentAt, now.AddMinutes(-1).UtcDateTime));
        return Identity(await database.PatientPortalAccess.FindOneAndUpdateAsync(Session(), eligible,
            Update.Set(doc => doc.InviteHash, inviteHash).Set(doc => doc.InviteExpiresAt, expiresAt.UtcDateTime)
                .Set(doc => doc.EmailSentAt, now.UtcDateTime), cancellationToken: ct));
    }

    public Task IssueAsync(PatientPortalIdentity identity, string inviteHash, DateTimeOffset expiresAt, CancellationToken ct) =>
        database.PatientPortalAccess.UpdateOneAsync(Session(), ForPatient(identity),
            ClearApproval.Set(doc => doc.InviteHash, inviteHash).Set(doc => doc.InviteExpiresAt, expiresAt.UtcDateTime),
            new UpdateOptions { IsUpsert = true }, ct);

    public Task RevokeAsync(PatientPortalIdentity identity, CancellationToken ct) =>
        database.PatientPortalAccess.DeleteOneAsync(Session(), ForPatient(identity), cancellationToken: ct);

    public async Task<PatientPortalIdentity?> RedeemAsync(string inviteHash, DateTimeOffset now, string sessionHash,
        DateTimeOffset sessionExpiresAt, DateTimeOffset? googleLinkUntil, DateTimeOffset? otpLinkUntil, CancellationToken ct)
    {
        var filter = ValidInvitation(inviteHash, now);
        var update = Update.Unset(doc => doc.InviteHash).Unset(doc => doc.InviteExpiresAt)
            .Set(doc => doc.SessionHash, sessionHash).Set(doc => doc.SessionExpiresAt, sessionExpiresAt.UtcDateTime)
            .Set(doc => doc.GoogleLinkUntil, googleLinkUntil?.UtcDateTime)
            .Set(doc => doc.OtpLinkUntil, otpLinkUntil?.UtcDateTime).Unset(doc => doc.OtpSession);
        return Identity(await database.PatientPortalAccess.FindOneAndUpdateAsync(filter, update, cancellationToken: ct));
    }

    public async Task<PatientPortalIdentity?> RedeemInvitationAsync(string inviteHash, DateTimeOffset now, CancellationToken ct) =>
        Identity(await database.PatientPortalAccess.FindOneAndUpdateAsync(Session(), ValidInvitation(inviteHash, now),
            ClearApproval.Unset(doc => doc.InviteHash).Unset(doc => doc.InviteExpiresAt), cancellationToken: ct));

    public async Task<PatientPortalIdentity?> FindLinkedAccountAsync(PatientAccountIdentity account, CancellationToken ct)
    {
        var filter = account.Provider == PatientIdentityProvider.Google
            ? Filter.Eq(doc => doc.GoogleSubjectHash, account.SubjectHash)
            : account.Provider == PatientIdentityProvider.Microsoft
                ? Filter.Eq(doc => doc.MicrosoftSubjectHash, account.SubjectHash)
                : Filter.Eq(doc => doc.EmailSubjectHash, account.SubjectHash);
        return Identity(await Find(filter).FirstOrDefaultAsync(ct));
    }

    public async Task<PatientPortalIdentity?> FindInvitationAsync(string inviteHash, DateTimeOffset now, CancellationToken ct) =>
        Identity(await Find(ValidInvitation(inviteHash, now)).FirstOrDefaultAsync(ct));

    private static FilterDefinition<PatientPortalAccessDocument> ValidInvitation(string inviteHash, DateTimeOffset now) =>
        Filter.Eq(doc => doc.InviteHash, inviteHash) & Filter.Gt(doc => doc.InviteExpiresAt, now.UtcDateTime) &
        Filter.Eq(doc => doc.LockedAt, null);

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
