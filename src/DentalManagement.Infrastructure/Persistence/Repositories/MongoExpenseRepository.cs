using DentalManagement.Application.Abstractions.Persistence;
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
        var doc = await _context.Expenses
            .Find(d => d.Id == id)
            .FirstOrDefaultAsync(cancellationToken);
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

        if (from.HasValue) filter &= builder.Gte(d => d.ExpenseDate, from.Value);
        if (to.HasValue)   filter &= builder.Lte(d => d.ExpenseDate, to.Value);
        if (category.HasValue) filter &= builder.Eq(d => d.Category, category.Value.ToString());

        var docs = await _context.Expenses
            .Find(filter)
            .SortByDescending(d => d.ExpenseDate)
            .ToListAsync(cancellationToken);

        return docs.Select(ExpenseDocumentMapper.ToDomain).ToList();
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