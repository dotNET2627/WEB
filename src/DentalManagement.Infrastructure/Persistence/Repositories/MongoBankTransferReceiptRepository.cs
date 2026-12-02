using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Billing;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoBankTransferReceiptRepository(MongoDatabaseContext database, MongoSessionAccessor sessions) : IBankTransferReceiptRepository
{
    public async Task<BankTransferReceipt?> GetAsync(string id, CancellationToken ct)
    {
        var finder = sessions.Current is { } session
            ? database.BankTransferReceipts.Find(session, receipt => receipt.Id == id)
            : database.BankTransferReceipts.Find(receipt => receipt.Id == id);
        var document = await finder.FirstOrDefaultAsync(ct);
        return document is null ? null : ToDomain(document);
    }

    public Task<bool> PaymentIsLinkedAsync(Guid paymentId, CancellationToken ct) =>
        database.BankTransferReceipts.Find(Session(), receipt => receipt.PaymentId == paymentId).AnyAsync(ct);

    public async Task<IReadOnlySet<Guid>> ConfirmedPaymentsAsync(Guid invoiceId, CancellationToken ct)
    {
        var items = await database.BankTransferReceipts.Find(Session(), receipt => receipt.InvoiceId == invoiceId &&
                (receipt.Status == BankTransferReceipt.Applied || receipt.Status == BankTransferReceipt.Matched))
            .Project(receipt => receipt.PaymentId).ToListAsync(ct);
        return items.OfType<Guid>().ToHashSet();
    }

    public async Task AddAsync(BankTransferReceipt receipt, CancellationToken ct)
    {
        try
        {
            await database.BankTransferReceipts.InsertOneAsync(Session(), ToDocument(receipt), cancellationToken: ct);
        }
        catch (MongoWriteException error) when (error.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(error);
        }
    }

    public async Task ReplaceAsync(BankTransferReceipt receipt, CancellationToken ct)
    {
        try
        {
            await database.BankTransferReceipts.ReplaceOneAsync(Session(), item => item.Id == receipt.Id,
                ToDocument(receipt), cancellationToken: ct);
        }
        catch (MongoWriteException error) when (error.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(error);
        }
    }

    public async Task<PagedResult<BankTransferReceipt>> ListAsync(Guid clinicId, string? status, PagedQuery paging, CancellationToken ct)
    {
        var builder = Builders<BankTransferReceiptDocument>.Filter;
        var filter = builder.Eq(receipt => receipt.ClinicId, clinicId);
        if (status is not null) filter &= builder.Eq(receipt => receipt.Status, status);
        var count = await database.BankTransferReceipts.CountDocumentsAsync(filter, cancellationToken: ct);
        var documents = await database.BankTransferReceipts.Find(filter)
            .SortByDescending(receipt => receipt.UpdatedAt).ThenByDescending(receipt => receipt.Id)
            .Skip((paging.Page - 1) * paging.PageSize).Limit(paging.PageSize).ToListAsync(ct);
        return new(documents.Select(ToDomain).ToArray(), paging.Page, paging.PageSize, count);
    }

    private IClientSessionHandle Session() =>
        sessions.Current ?? throw new InvalidOperationException("Bank transfer changes require a transaction.");

    private static BankTransferReceipt ToDomain(BankTransferReceiptDocument r) =>
        new(r.Id, r.ClinicId, r.Reference, r.Amount, r.Memo, r.BankPaidAt, r.UpdatedAt, r.Status, r.ReviewReason, r.InvoiceId, r.PaymentId);

    private static BankTransferReceiptDocument ToDocument(BankTransferReceipt r) =>
        new(r.Id, r.ClinicId, r.Reference, r.Amount, r.Memo, r.BankPaidAt, r.UpdatedAt, r.Status, r.ReviewReason, r.InvoiceId, r.PaymentId);
}
