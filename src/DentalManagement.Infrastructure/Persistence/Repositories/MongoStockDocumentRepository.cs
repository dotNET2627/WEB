using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Documents;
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

    public async Task<PagedResult<StockDocument>> ListAsync(Guid clinicId, StockDocumentKind? kind, PagedQuery query, CancellationToken ct, Guid? patientId = null)
    {
        var builder = Builders<StockPostingDocument>.Filter;
        var filter = builder.Eq(doc => doc.ClinicId, clinicId) | builder.Eq(doc => doc.DestinationClinicId, clinicId);
        if (kind.HasValue) filter &= builder.Eq(doc => doc.Kind, kind.Value);
        if (patientId.HasValue)
            filter &= builder.Eq(doc => doc.ClinicId, clinicId) & builder.Eq(doc => doc.PatientId, patientId) &
                builder.Eq(doc => doc.Kind, StockDocumentKind.Issue) &
                (builder.Eq(doc => doc.IssuePurpose, StockIssuePurpose.Procedure) |
                 builder.Eq(doc => doc.IssuePurpose, StockIssuePurpose.Prescription)) &
                builder.Eq(doc => doc.Status, StockDocumentStatus.Posted);
        var total = await database.StockDocuments.CountDocumentsAsync(filter, cancellationToken: ct);
        var page = query.NormalizedPage;
        var size = query.NormalizedPageSize;
        var list = await database.StockDocuments.Find(filter).SortByDescending(doc => doc.CreatedAt)
            .ThenByDescending(doc => doc.Id).Skip((page - 1) * size).Limit(size)
            .Project<StockPostingDocument>(Builders<StockPostingDocument>.Projection.Exclude(doc => doc.ImageDataUrl))
            .ToListAsync(ct);
        var docs = list.Select(ToDomain).ToArray();
        // Older issues predate the line snapshot. Resolve their item IDs in one clinic-scoped query.
        if (patientId.HasValue)
        {
            var unknown = docs.SelectMany(d => d.Lines).Where(l => !l.IsMedicine.HasValue)
                .Select(l => l.ItemId).Distinct().ToArray();
            if (unknown.Length > 0)
            {
                var medicines = (await database.InventoryItems.Find(i =>
                    i.ClinicId == clinicId && unknown.Contains(i.Id) && i.Medicine != null)
                    .Project(i => i.Id).ToListAsync(ct)).ToHashSet();
                docs = docs.Select(d => d with
                {
                    Lines = d.Lines.Select(l => l.IsMedicine.HasValue ? l :
                        l with { IsMedicine = medicines.Contains(l.ItemId) }).ToArray()
                }).ToArray();
            }
        }
        return new(docs, page, size, total);
    }

    public async Task<IReadOnlyCollection<StockBalance>> BalancesAsync(Guid clinicId, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        var batches = await database.InventoryBatches.Find(b => b.ClinicId == clinicId)
            .Project(b => new { b.InventoryItemId, b.QuantityOnHand }).ToListAsync(ct);
        var totals = batches.GroupBy(b => b.InventoryItemId)
            .ToDictionary(g => g.Key, g => new StockBalance(g.Key, 0, 0, 0, g.Sum(b => (long)b.QuantityOnHand)));

        // The history endpoint only returns the last 200 transactions. Stream the ledger instead.
        using var cursor = await database.InventoryTransactions.Find(t => t.ClinicId == clinicId)
            .Project(t => new { t.InventoryItemId, t.CreatedAt, t.Type, t.Quantity, t.Note }).ToCursorAsync(ct);
        while (await cursor.MoveNextAsync(ct))
        {
            foreach (var t in cursor.Current)
            {
                var id = t.InventoryItemId;
                var current = totals.TryGetValue(id, out var value) ? value : new StockBalance(id, 0, 0, 0, 0);
                totals[id] = current.Apply(from, to, t.CreatedAt, t.Type, t.Quantity, t.Note);
            }
        }
        return totals.Values;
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
            line.PreviousQuantity, line.DestinationItemId, line.DestinationBatchId, line.IsMedicine, line.PrescriptionId)).ToArray();
        var update = Builders<StockPostingDocument>.Update
            .Set(doc => doc.Status, document.Status)
            .Set(doc => doc.IssuePurpose, document.IssuePurpose)
            .Set(doc => doc.DestinationClinicId, document.DestinationClinicId)
            .Set(doc => doc.DestinationClinicName, document.DestinationClinicName)
            .Set(doc => doc.SupplierId, document.SupplierId)
            .Set(doc => doc.SupplierName, document.SupplierName)
            .Set(doc => doc.ExternalReference, document.ExternalReference)
            .Set(doc => doc.Note, document.Note)
            .Set(doc => doc.PostingDate, document.PostingDate)
            .Set(doc => doc.Paid, document.Paid)
            .Set(doc => doc.ImageDataUrl, document.ImageDataUrl)
            .Set(doc => doc.PatientId, document.PatientId)
            .Set(doc => doc.PatientName, document.PatientName)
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
            line.DestinationItemId, line.DestinationBatchId, line.IsMedicine, line.PrescriptionId)).ToArray(), doc.IssuePurpose, doc.PostingDate, doc.Paid,
        doc.ImageDataUrl, doc.PatientId, doc.PatientName);
}
