using System.Text.RegularExpressions;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Domain.Billing;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoInvoiceRepository : IInvoiceRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoInvoiceRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    private IMongoCollection<UnallocatedReceipt> Unallocated =>
        _context.Database.GetCollection<UnallocatedReceipt>("unallocatedReceipts");

    public async Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(
        Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct)
    {
        var filter = Builders<UnallocatedReceipt>.Filter.Where(r => r.ClinicId == clinicId && r.PatientId == patientId);
        if (receiptId.HasValue) filter &= Builders<UnallocatedReceipt>.Filter.Eq(r => r.Id, receiptId.Value);
        var query = _sessionAccessor.Current is { } session ? Unallocated.Find(session, filter) : Unallocated.Find(filter);
        return await query.ToListAsync(ct);
    }

    public async Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct)
    {
        var session = _sessionAccessor.Current ?? throw new InvalidOperationException("Receipt writes require a transaction.");
        var filter = Builders<UnallocatedReceipt>.Filter.Where(r =>
            r.Id == receiptId && r.ClinicId == clinicId && r.PatientId == patientId);
        if (payment == null)
            await Unallocated.DeleteOneAsync(session, filter, cancellationToken: ct);
        else
            await Unallocated.ReplaceOneAsync(session, filter,
                new UnallocatedReceipt(receiptId, clinicId, patientId, Guid.NewGuid(), payment),
                new ReplaceOptions { IsUpsert = true }, ct);
    }

    public async Task<Invoice?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var find = _sessionAccessor.Current is { } session
            ? _context.Invoices.Find(session, d => d.Id == id)
            : _context.Invoices.Find(d => d.Id == id);
        var doc = await find.FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : InvoiceDocumentMapper.ToDomain(doc);
    }

    public async Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct)
    {
        var payment = Builders<PaymentDocument>.Filter;
        var filter = Builders<InvoiceDocument>.Filter.Eq(invoice => invoice.ClinicId, clinicId) &
            Builders<InvoiceDocument>.Filter.ElemMatch(invoice => invoice.Payments,
                payment.Regex(entry => entry.Method, new BsonRegularExpression(@"^\s*Transfer\s*$", "i")) &
                payment.Regex(entry => entry.Reference, new BsonRegularExpression($@"^\s*{Regex.Escape(reference)}\s*$", "i")) &
                payment.Gt(entry => entry.Amount, 0) & payment.Eq(entry => entry.RefundedPaymentId, null));
        var find = _sessionAccessor.Current is { } session
            ? _context.Invoices.Find(session, filter)
            : _context.Invoices.Find(filter);
        return (await find.Limit(2).ToListAsync(ct)).Select(InvoiceDocumentMapper.ToDomain).ToArray();
    }

    public async Task<IReadOnlyList<Invoice>> GetByClinicAsync(
        Guid clinicId,
        DateTimeOffset? from,
        DateTimeOffset? to,
        Guid? patientId,
        CancellationToken cancellationToken)
    {
        var builder = Builders<InvoiceDocument>.Filter;
        var filter = builder.Eq(d => d.ClinicId, clinicId);
        if (patientId.HasValue) filter &= builder.Eq(d => d.PatientId, patientId.Value);
        if (from.HasValue) filter &= builder.Gte(d => d.IssuedAt, from.Value);
        if (to.HasValue)   filter &= builder.Lte(d => d.IssuedAt, to.Value);

        var find = _sessionAccessor.Current is { } session
            ? _context.Invoices.Find(session, filter)
            : _context.Invoices.Find(filter);
        var docs = await find.SortByDescending(d => d.IssuedAt).ToListAsync(cancellationToken);
        return docs.Select(InvoiceDocumentMapper.ToDomain).ToList();
    }

    public async Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(
        Guid clinicId,
        DateTimeOffset? from,
        DateTimeOffset? to,
        CancellationToken cancellationToken)
    {
        var builder = Builders<InvoiceDocument>.Filter;
        var filter = builder.Eq(d => d.ClinicId, clinicId);

        if (from.HasValue || to.HasValue)
        {
            var issuedFilter = builder.Empty;
            var paymentFilter = builder.Empty;

            if (from.HasValue && to.HasValue)
            {
                issuedFilter = builder.Gte(d => d.IssuedAt, from.Value) & builder.Lte(d => d.IssuedAt, to.Value);
                paymentFilter = builder.ElemMatch(d => d.Payments, p => p.PaidAt >= from.Value && p.PaidAt <= to.Value);
            }
            else if (from.HasValue)
            {
                issuedFilter = builder.Gte(d => d.IssuedAt, from.Value);
                paymentFilter = builder.ElemMatch(d => d.Payments, p => p.PaidAt >= from.Value);
            }
            else if (to.HasValue)
            {
                issuedFilter = builder.Lte(d => d.IssuedAt, to.Value);
                paymentFilter = builder.ElemMatch(d => d.Payments, p => p.PaidAt <= to.Value);
            }

            var hasDebt = builder.In(d => d.Status, new[] { "Unpaid", "PartiallyPaid" });
            filter &= (issuedFilter | paymentFilter | hasDebt);
        }

        var docs = await _context.Invoices
            .Find(filter)
            .SortByDescending(d => d.IssuedAt)
            .ToListAsync(cancellationToken);

        return docs.Select(InvoiceDocumentMapper.ToDomain).ToList();
    }

    public Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken cancellationToken) =>
        _context.Invoices
            .Find(d => d.ClinicId == clinicId && d.InvoiceNumber == invoiceNumber)
            .AnyAsync(cancellationToken);

    public async Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken cancellationToken)
    {
        // Pattern: HD-YYYYMM-NNNN  (e.g. HD-202611-0023)
        var prefix = $"HD-{DateTime.UtcNow:yyyyMM}-";
        var count = await _context.Invoices
            .Find(d => d.ClinicId == clinicId && d.InvoiceNumber.StartsWith(prefix))
            .CountDocumentsAsync(cancellationToken);
        return $"{prefix}{(count + 1):D4}";
    }

    public async Task AddAsync(Invoice invoice, CancellationToken cancellationToken)
    {
        var doc = InvoiceDocumentMapper.ToDocument(invoice);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.Invoices.InsertOneAsync(session, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.Invoices.InsertOneAsync(doc, cancellationToken: cancellationToken);
    }

    public async Task ReplaceAsync(Invoice invoice, CancellationToken cancellationToken)
    {
        var doc = InvoiceDocumentMapper.ToDocument(invoice);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.Invoices.ReplaceOneAsync(session, d => d.Id == invoice.Id, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.Invoices.ReplaceOneAsync(d => d.Id == invoice.Id, doc, cancellationToken: cancellationToken);
    }
}
