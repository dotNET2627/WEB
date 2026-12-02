using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientAccountLinkRepository(MongoDatabaseContext database, MongoSessionAccessor sessions)
    : IPatientAccountLinkRepository
{
    public async Task<IReadOnlyList<PatientAccountLink>> GetByAccountAsync(string accountSubjectHash, CancellationToken ct)
    {
        var docs = await Find(Builders<PatientAccountLinkDocument>.Filter
                .Eq(doc => doc.AccountSubjectHash, accountSubjectHash))
            .SortBy(doc => doc.CreatedAt)
            .ToListAsync(ct);
        return docs.Select(ToDomain).ToArray();
    }

    public async Task<IReadOnlyList<PatientAccountLink>> GetByPatientAsync(Guid clinicId, Guid patientId, CancellationToken ct)
    {
        var docs = await Find(Builders<PatientAccountLinkDocument>.Filter
                .Eq(doc => doc.ClinicId, clinicId) & Builders<PatientAccountLinkDocument>.Filter
                .Eq(doc => doc.PatientId, patientId))
            .SortBy(doc => doc.CreatedAt)
            .ToListAsync(ct);
        return docs.Select(ToDomain).ToArray();
    }

    public async Task<PatientAccountLink?> FindAsync(string accountSubjectHash, Guid patientId, CancellationToken ct)
    {
        var doc = await Find(Builders<PatientAccountLinkDocument>.Filter
                .Eq(doc => doc.AccountSubjectHash, accountSubjectHash) & Builders<PatientAccountLinkDocument>.Filter
                .Eq(doc => doc.PatientId, patientId))
            .FirstOrDefaultAsync(ct);
        return doc is null ? null : ToDomain(doc);
    }

    public async Task CreateAsync(PatientAccountLink link, CancellationToken ct)
    {
        try
        {
            await database.PatientAccountLinks.InsertOneAsync(Session(), new PatientAccountLinkDocument
            {
                Id = link.Id,
                AccountSubjectHash = link.AccountSubjectHash,
                Provider = link.Provider,
                PatientId = link.PatientId,
                ClinicId = link.ClinicId,
                Relationship = link.Relationship,
                ConsentVersion = link.ConsentVersion,
                ConsentAt = link.ConsentAt?.UtcDateTime,
                CreatedAt = link.CreatedAt.UtcDateTime,
                CreatedBy = link.CreatedBy,
                VerifiedAt = link.VerifiedAt?.UtcDateTime,
                VerifiedBy = link.VerifiedBy,
                LastUsedAt = link.LastUsedAt?.UtcDateTime
            }, cancellationToken: ct);
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(exception);
        }
    }

    public Task TouchAsync(string accountSubjectHash, Guid patientId, DateTimeOffset now, CancellationToken ct) =>
        database.PatientAccountLinks.UpdateOneAsync(Session(), ForLink(accountSubjectHash, patientId),
            Builders<PatientAccountLinkDocument>.Update.Set(doc => doc.LastUsedAt, now.UtcDateTime),
            cancellationToken: ct);

    public async Task<bool> DeleteAsync(string accountSubjectHash, Guid patientId, CancellationToken ct)
    {
        var result = await database.PatientAccountLinks.DeleteOneAsync(Session(), ForLink(accountSubjectHash, patientId),
            cancellationToken: ct);
        return result.DeletedCount == 1;
    }

    public Task DeleteByPatientAsync(Guid clinicId, Guid patientId, CancellationToken ct) =>
        database.PatientAccountLinks.DeleteManyAsync(Session(),
            Builders<PatientAccountLinkDocument>.Filter.Eq(doc => doc.ClinicId, clinicId) &
            Builders<PatientAccountLinkDocument>.Filter.Eq(doc => doc.PatientId, patientId), cancellationToken: ct);

    private IFindFluent<PatientAccountLinkDocument, PatientAccountLinkDocument> Find(
        FilterDefinition<PatientAccountLinkDocument> filter) =>
        sessions.Current is { } session
            ? database.PatientAccountLinks.Find(session, filter)
            : database.PatientAccountLinks.Find(filter);

    private IClientSessionHandle Session() =>
        sessions.Current ?? throw new InvalidOperationException("Portal account link changes require a transaction.");

    private static FilterDefinition<PatientAccountLinkDocument> ForLink(string accountSubjectHash, Guid patientId) =>
        Builders<PatientAccountLinkDocument>.Filter.Eq(doc => doc.AccountSubjectHash, accountSubjectHash) &
        Builders<PatientAccountLinkDocument>.Filter.Eq(doc => doc.PatientId, patientId);

    private static PatientAccountLink ToDomain(PatientAccountLinkDocument doc) => new(
        doc.Id, doc.AccountSubjectHash, doc.Provider, doc.PatientId, doc.ClinicId, doc.Relationship,
        doc.ConsentVersion, doc.ConsentAt is { } consent ? new DateTimeOffset(consent, TimeSpan.Zero) : null,
        new DateTimeOffset(doc.CreatedAt, TimeSpan.Zero), doc.CreatedBy,
        doc.VerifiedAt is { } verified ? new DateTimeOffset(verified, TimeSpan.Zero) : null, doc.VerifiedBy,
        doc.LastUsedAt is { } used ? new DateTimeOffset(used, TimeSpan.Zero) : null);
}
