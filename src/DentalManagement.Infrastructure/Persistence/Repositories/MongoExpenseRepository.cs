using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Appointments;
using DentalManagement.Domain.Financial;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoExpenseRepository : IExpenseRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoExpenseRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<Expense?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var find = _sessionAccessor.Current is { } session
            ? _context.Expenses.Find(session, d => d.Id == id)
            : _context.Expenses.Find(d => d.Id == id);
        var doc = await find.FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : ExpenseDocumentMapper.ToDomain(doc);
    }

    public async Task<Expense?> GetBySourceAsync(
        Guid clinicId,
        ExpenseSourceType sourceType,
        Guid sourceId,
        CancellationToken cancellationToken)
    {
        var sourceTypeName = sourceType.ToString();
        var find = _sessionAccessor.Current is { } session
            ? _context.Expenses.Find(session, d =>
                d.ClinicId == clinicId && d.SourceType == sourceTypeName && d.SourceId == sourceId)
            : _context.Expenses.Find(d =>
                d.ClinicId == clinicId && d.SourceType == sourceTypeName && d.SourceId == sourceId);

        var doc = await find.FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : ExpenseDocumentMapper.ToDomain(doc);
    }

    public async Task<IReadOnlyList<Expense>> GetByClinicAsync(
        Guid clinicId,
        DateTimeOffset? from,
        DateTimeOffset? to,
        ExpenseCategory? category,
        CancellationToken cancellationToken)
    {
        var builder = Builders<ExpenseDocument>.Filter;
        var filter = builder.Eq(d => d.ClinicId, clinicId);

        if (from.HasValue) filter &= builder.Gte(d => d.ExpenseDate, from.Value.ToUniversalTime());
        if (to.HasValue)   filter &= builder.Lte(d => d.ExpenseDate, to.Value.ToUniversalTime());
        if (category.HasValue) filter &= builder.Eq(d => d.Category, category.Value.ToString());

        var find = _sessionAccessor.Current is { } session
            ? _context.Expenses.Find(session, filter)
            : _context.Expenses.Find(filter);

        var docs = await find
            .SortByDescending(d => d.ExpenseDate)
            .ThenByDescending(d => d.CreatedAt)
            .ToListAsync(cancellationToken);

        return docs.Select(ExpenseDocumentMapper.ToDomain).ToList();
    }

    public async Task<string> GenerateNextVoucherNumberAsync(
        Guid clinicId,
        DateTimeOffset expenseDate,
        CancellationToken cancellationToken)
    {
        var local = expenseDate.ToOffset(AppointmentSchedule.ClinicOffset);
        var prefix = $"PC-{local:yyyyMM}-";
        var filter = Builders<ExpenseDocument>.Filter.And(
            Builders<ExpenseDocument>.Filter.Eq(d => d.ClinicId, clinicId),
            Builders<ExpenseDocument>.Filter.Regex(d => d.VoucherNumber, $"^{prefix}"));

        var count = _sessionAccessor.Current is { } session
            ? await _context.Expenses.CountDocumentsAsync(session, filter, cancellationToken: cancellationToken)
            : await _context.Expenses.CountDocumentsAsync(filter, cancellationToken: cancellationToken);

        return $"{prefix}{count + 1:D4}";
    }

    public async Task AddAsync(Expense expense, CancellationToken cancellationToken)
    {
        var doc = ExpenseDocumentMapper.ToDocument(expense);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.Expenses.InsertOneAsync(session, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.Expenses.InsertOneAsync(doc, cancellationToken: cancellationToken);
    }

    public async Task ReplaceAsync(Expense expense, CancellationToken cancellationToken)
    {
        var doc = ExpenseDocumentMapper.ToDocument(expense);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.Expenses.ReplaceOneAsync(session, d => d.Id == expense.Id, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.Expenses.ReplaceOneAsync(d => d.Id == expense.Id, doc, cancellationToken: cancellationToken);
    }
}
