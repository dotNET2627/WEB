using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Domain.Recalls;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using DentalManagement.Infrastructure.Persistence.Mongo;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoFollowUpRecallRepository(MongoDbContext context) : IFollowUpRecallRepository
{
    private readonly IMongoCollection<FollowUpRecallDocument> _collection =
        context.GetCollection<FollowUpRecallDocument>("follow_up_recalls");

    public async Task<FollowUpRecall?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var doc = await _collection.Find(x => x.Id == id).FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : FollowUpRecallDocumentMapper.ToDomain(doc);
    }

    public async Task<FollowUpRecall?> GetByTreatmentStepIdAsync(
        Guid clinicId,
        Guid treatmentStepId,
        CancellationToken cancellationToken)
    {
        var doc = await _collection
            .Find(x => x.ClinicId == clinicId && x.TreatmentStepId == treatmentStepId)
            .FirstOrDefaultAsync(cancellationToken);

        return doc is null ? null : FollowUpRecallDocumentMapper.ToDomain(doc);
    }

    public async Task<IReadOnlyList<FollowUpRecall>> GetByClinicAsync(
        Guid clinicId,
        FollowUpRecallStatus? status,
        DateTimeOffset? fromDate,
        DateTimeOffset? toDate,
        CancellationToken cancellationToken)
    {
        var builder = Builders<FollowUpRecallDocument>.Filter;
        var filter = builder.Eq(x => x.ClinicId, clinicId);

        if (status.HasValue)
        {
            filter &= builder.Eq(x => x.Status, status.Value.ToString());
        }

        if (fromDate.HasValue)
        {
            filter &= builder.Gte(x => x.DueDate, fromDate.Value);
        }

        if (toDate.HasValue)
        {
            filter &= builder.Lte(x => x.DueDate, toDate.Value);
        }

        var docs = await _collection
            .Find(filter)
            .SortBy(x => x.DueDate)
            .ToListAsync(cancellationToken);

        return docs.Select(FollowUpRecallDocumentMapper.ToDomain).ToList();
    }

    public async Task AddAsync(FollowUpRecall recall, CancellationToken cancellationToken)
    {
        var doc = FollowUpRecallDocumentMapper.ToDocument(recall);
        await _collection.InsertOneAsync(doc, cancellationToken: cancellationToken);
    }

    public async Task ReplaceAsync(FollowUpRecall recall, CancellationToken cancellationToken)
    {
        var doc = FollowUpRecallDocumentMapper.ToDocument(recall);
        await _collection.ReplaceOneAsync(x => x.Id == recall.Id, doc, cancellationToken: cancellationToken);
    }
}
