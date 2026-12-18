using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Domain.Payroll;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoStaffSalaryRepository : IStaffSalaryRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoStaffSalaryRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<IReadOnlyList<StaffSalary>> GetByUserIdsAsync(
        IEnumerable<Guid> userIds, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().ToArray();
        if (ids.Length == 0) return [];

        var filter = Builders<StaffSalaryDocument>.Filter.In(x => x.UserId, ids);
        var docs = _sessionAccessor.Current is { } session
            ? await _context.StaffSalaries.Find(session, filter).ToListAsync(cancellationToken)
            : await _context.StaffSalaries.Find(filter).ToListAsync(cancellationToken);

        return docs.Select(x => new StaffSalary(x.UserId, x.BaseSalary, x.UpdatedAt, x.UpdatedBy)).ToArray();
    }

    public async Task UpsertAsync(StaffSalary salary, CancellationToken cancellationToken)
    {
        var filter = Builders<StaffSalaryDocument>.Filter.Eq(x => x.UserId, salary.UserId);
        var update = Builders<StaffSalaryDocument>.Update
            .Set(x => x.BaseSalary, salary.BaseSalary)
            .Set(x => x.UpdatedBy, salary.UpdatedBy)
            .Set(x => x.UpdatedAt, salary.UpdatedAt)
            .SetOnInsert(x => x.Id, Guid.NewGuid())
            .SetOnInsert(x => x.UserId, salary.UserId)
            .SetOnInsert(x => x.CreatedAt, salary.UpdatedAt);
        var options = new UpdateOptions { IsUpsert = true };

        if (_sessionAccessor.Current is { } session)
        {
            await _context.StaffSalaries.UpdateOneAsync(session, filter, update, options, cancellationToken);
            return;
        }
        await _context.StaffSalaries.UpdateOneAsync(filter, update, options, cancellationToken);
    }
}

public sealed class MongoStaffBonusRepository : IStaffBonusRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoStaffBonusRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<StaffBonus?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var doc = _sessionAccessor.Current is { } session
            ? await _context.StaffBonuses.Find(session, x => x.Id == id).FirstOrDefaultAsync(cancellationToken)
            : await _context.StaffBonuses.Find(x => x.Id == id).FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : ToDomain(doc);
    }

    public async Task<IReadOnlyList<StaffBonus>> ListAllAsync(CancellationToken cancellationToken)
    {
        var find = _sessionAccessor.Current is { } session
            ? _context.StaffBonuses.Find(session, Builders<StaffBonusDocument>.Filter.Empty)
            : _context.StaffBonuses.Find(Builders<StaffBonusDocument>.Filter.Empty);
        var docs = await find
            .SortByDescending(x => x.AwardedAt).ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);
        return docs.Select(ToDomain).ToArray();
    }

    public async Task<IReadOnlyList<StaffBonus>> ListByUserIdsAsync(
        IEnumerable<Guid> userIds, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().ToArray();
        if (ids.Length == 0) return [];

        var filter = Builders<StaffBonusDocument>.Filter.In(x => x.UserId, ids);
        var find = _sessionAccessor.Current is { } session
            ? _context.StaffBonuses.Find(session, filter)
            : _context.StaffBonuses.Find(filter);
        var docs = await find
            .SortByDescending(x => x.AwardedAt).ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);
        return docs.Select(ToDomain).ToArray();
    }

    public async Task AddAsync(StaffBonus bonus, CancellationToken cancellationToken)
    {
        var doc = ToDocument(bonus);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.StaffBonuses.InsertOneAsync(session, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.StaffBonuses.InsertOneAsync(doc, cancellationToken: cancellationToken);
    }

    public async Task UpdateAsync(StaffBonus bonus, CancellationToken cancellationToken)
    {
        var doc = ToDocument(bonus);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.StaffBonuses.ReplaceOneAsync(session, x => x.Id == bonus.Id, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.StaffBonuses.ReplaceOneAsync(x => x.Id == bonus.Id, doc, cancellationToken: cancellationToken);
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        if (_sessionAccessor.Current is { } session)
        {
            await _context.StaffBonuses.DeleteOneAsync(
                session, Builders<StaffBonusDocument>.Filter.Eq(x => x.Id, id), cancellationToken: cancellationToken);
            return;
        }
        await _context.StaffBonuses.DeleteOneAsync(x => x.Id == id, cancellationToken);
    }

    private static StaffBonus ToDomain(StaffBonusDocument x) =>
        new(x.Id, x.UserId, x.Amount, x.Reason, x.AwardedAt, x.CreatedAt, x.UpdatedAt, x.CreatedBy);

    private static StaffBonusDocument ToDocument(StaffBonus x) => new()
    {
        Id = x.Id,
        UserId = x.UserId,
        Amount = x.Amount,
        Reason = x.Reason,
        AwardedAt = x.AwardedAt,
        CreatedBy = x.CreatedBy,
        CreatedAt = x.CreatedAt,
        UpdatedAt = x.UpdatedAt
    };
}
