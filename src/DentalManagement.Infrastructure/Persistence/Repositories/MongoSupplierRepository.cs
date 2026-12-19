using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Inventory;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoSupplierRepository(MongoDatabaseContext database, MongoSessionAccessor sessions) : ISupplierRepository
{
    public async Task<Supplier?> GetAsync(Guid clinicId, Guid id, CancellationToken ct)
    {
        var filter = Builders<SupplierDocument>.Filter.Where(doc => doc.ClinicId == clinicId && doc.Id == id);
        var query = sessions.Current is { } session ? database.Suppliers.Find(session, filter) : database.Suppliers.Find(filter);
        return await query.FirstOrDefaultAsync(ct) is { } result ? ToDomain(result) : null;
    }

    public async Task<PagedResult<Supplier>> ListAsync(Guid clinicId, string? search, bool activeOnly, PagedQuery query, CancellationToken ct)
    {
        var builder = Builders<SupplierDocument>.Filter;
        var filter = builder.Eq(doc => doc.ClinicId, clinicId);
        if (activeOnly) filter &= builder.Eq(doc => doc.IsActive, true);
        if (!string.IsNullOrWhiteSpace(search))
            filter &= builder.Regex(doc => doc.NameKey, new BsonRegularExpression(
                System.Text.RegularExpressions.Regex.Escape(search.Trim().ToUpperInvariant())));
        var total = await database.Suppliers.CountDocumentsAsync(filter, cancellationToken: ct);
        var page = query.NormalizedPage;
        var size = query.NormalizedPageSize;
        var list = await database.Suppliers.Find(filter).SortBy(doc => doc.NameKey)
            .ThenBy(doc => doc.Id).Skip((page - 1) * size).Limit(size).ToListAsync(ct);
        return new(list.Select(ToDomain).ToArray(), page, size, total);
    }

    public async Task SaveAsync(Supplier supplier, bool isNew, CancellationToken ct)
    {
        var doc = new SupplierDocument
        {
            Id = supplier.Id, ClinicId = supplier.ClinicId, Name = supplier.Name, NameKey = supplier.Name.ToUpperInvariant(),
            Phone = supplier.Phone, Email = supplier.Email, Address = supplier.Address, Note = supplier.Note,
            IsActive = supplier.IsActive, CreatedAt = supplier.CreatedAt, UpdatedAt = supplier.UpdatedAt
        };
        try
        {
            if (isNew)
            {
                if (sessions.Current is { } session)
                    await database.Suppliers.InsertOneAsync(session, doc, cancellationToken: ct);
                else
                    await database.Suppliers.InsertOneAsync(doc, cancellationToken: ct);
            }
            else if (sessions.Current is { } session)
            {
                await database.Suppliers.ReplaceOneAsync(session, item => item.ClinicId == doc.ClinicId && item.Id == doc.Id,
                    doc, cancellationToken: ct);
            }
            else
            {
                await database.Suppliers.ReplaceOneAsync(item => item.ClinicId == doc.ClinicId && item.Id == doc.Id,
                    doc, cancellationToken: ct);
            }
        }
        catch (MongoWriteException error) when (error.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateStockRecordException(error);
        }
    }

    private static Supplier ToDomain(SupplierDocument doc) => new(doc.Id, doc.ClinicId, doc.Name, doc.Phone, doc.Email,
        doc.Address, doc.Note, doc.IsActive, doc.CreatedAt, doc.UpdatedAt);
}
