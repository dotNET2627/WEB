using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Inventory;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoStockDocumentRepository(MongoDatabaseContext database, MongoSessionAccessor sessions)
    : IStockDocumentRepository
{
    private IFindFluent<StockPostingDocument, StockPostingDocument> Find(Guid id) =>
        sessions.Current is { } session ? database.StockDocuments.Find(session, doc => doc.Id == id)
            : database.StockDocuments.Find(doc => doc.Id == id);

    public async Task<StockDocument?> GetAsync(Guid id, CancellationToken ct) =>
        await Find(id).FirstOrDefaultAsync(ct) is { } doc ? ToDomain(doc) : null;

    public async Task<string?> GetFingerprintAsync(Guid id, CancellationToken ct) =>
        await Find(id).Project(doc => doc.Fingerprint).FirstOrDefaultAsync(ct);

    public async Task<PagedResult<StockDocument>> ListAsync(Guid clinicId, StockDocumentKind? kind, PagedQuery query, CancellationToken ct)
    {
        var builder = Builders<StockPostingDocument>.Filter;
        var filter = builder.Eq(doc => doc.ClinicId, clinicId) | builder.Eq(doc => doc.DestinationClinicId, clinicId);
        if (kind.HasValue) filter &= builder.Eq(doc => doc.Kind, kind.Value);
        var total = await database.StockDocuments.CountDocumentsAsync(filter, cancellationToken: ct);
        var page = query.NormalizedPage;
        var size = query.NormalizedPageSize;
        var list = await database.StockDocuments.Find(filter).SortByDescending(doc => doc.CreatedAt)
            .ThenByDescending(doc => doc.Id).Skip((page - 1) * size).Limit(size).ToListAsync(ct);
        return new(list.Select(ToDomain).ToArray(), page, size, total);
    }

    public async Task AddAsync(StockDocument document, string fingerprint, CancellationToken ct)
    {
        var record = new StockPostingDocument
        {
            Id = document.Id, ClinicId = document.ClinicId, ClinicName = document.ClinicName,
            Kind = document.Kind, Status = document.Status, CreatedBy = document.CreatedBy,
            CreatedAt = document.CreatedAt, UpdatedAt = document.CreatedAt, Note = document.Note, Fingerprint = fingerprint
        };
        try
        {
            await database.StockDocuments.InsertOneAsync(Session(), record, cancellationToken: ct);
        }
        catch (MongoWriteException error) when (error.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateStockRecordException(error);
        }
    }

    public Task UpdateAsync(StockDocument document, CancellationToken ct)
    {
        var lines = document.Lines.Select(line => new StockPostingLine(line.ItemId, line.ItemCode, line.ItemName,
            line.Unit, line.BatchId, line.BatchNumber, line.ExpirationDate, line.Quantity, line.UnitCost,
            line.PreviousQuantity, line.DestinationItemId, line.DestinationBatchId)).ToArray();
        var update = Builders<StockPostingDocument>.Update
            .Set(doc => doc.Status, document.Status)
            .Set(doc => doc.IssuePurpose, document.IssuePurpose)
            .Set(doc => doc.DestinationClinicId, document.DestinationClinicId)
            .Set(doc => doc.DestinationClinicName, document.DestinationClinicName)
            .Set(doc => doc.SupplierId, document.SupplierId)
            .Set(doc => doc.SupplierName, document.SupplierName)
            .Set(doc => doc.ExternalReference, document.ExternalReference)
            .Set(doc => doc.Lines, lines)
            .Set(doc => doc.ClosedBy, document.ClosedBy)
            .Set(doc => doc.ClosedAt, document.ClosedAt)
            .Set(doc => doc.CloseReason, document.CloseReason)
            .Set(doc => doc.UpdatedAt, document.ClosedAt ?? document.CreatedAt);
        return database.StockDocuments.UpdateOneAsync(Session(), doc => doc.Id == document.Id,
            update, cancellationToken: ct);
    }

    private IClientSessionHandle Session() =>
        sessions.Current ?? throw new InvalidOperationException("Stock posting requires a MongoDB transaction.");

    private static StockDocument ToDomain(StockPostingDocument doc) => new(doc.Id, doc.ClinicId, doc.ClinicName,
        doc.Kind, doc.Status, doc.DestinationClinicId, doc.DestinationClinicName, doc.SupplierId, doc.SupplierName,
        doc.ExternalReference, doc.Note, doc.CreatedBy, doc.CreatedAt, doc.ClosedBy, doc.ClosedAt, doc.CloseReason,
        doc.Lines.Select(line => new StockDocumentLine(line.ItemId, line.ItemCode, line.ItemName, line.Unit, line.BatchId,
            line.BatchNumber, line.ExpirationDate, line.Quantity, line.UnitCost, line.PreviousQuantity,
            line.DestinationItemId, line.DestinationBatchId)).ToArray(), doc.IssuePurpose);
}
