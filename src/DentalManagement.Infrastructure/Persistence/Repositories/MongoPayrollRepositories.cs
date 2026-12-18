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

    public async Task<IReadOnlyList<StaffSalaryRecord>> GetHistoryAsync(Guid userId, CancellationToken cancellationToken)
    {
        var filter = Builders<StaffSalaryHistoryDocument>.Filter.Eq(x => x.UserId, userId);
        var find = _sessionAccessor.Current is { } session
            ? _context.StaffSalaryHistory.Find(session, filter)
            : _context.StaffSalaryHistory.Find(filter);
        var docs = await find
            .SortByDescending(x => x.EffectiveFrom).ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);
        return docs.Select(ToDomain).ToArray();
    }

    public async Task<IReadOnlyList<StaffSalaryRecord>> GetCurrentByUserIdsAsync(
        IEnumerable<Guid> userIds, DateOnly asOf, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().ToArray();
        if (ids.Length == 0) return [];

        var filter = Builders<StaffSalaryHistoryDocument>.Filter.And(
            Builders<StaffSalaryHistoryDocument>.Filter.In(x => x.UserId, ids),
            Builders<StaffSalaryHistoryDocument>.Filter.Lte(x => x.EffectiveFrom, asOf));
        var find = _sessionAccessor.Current is { } session
            ? _context.StaffSalaryHistory.Find(session, filter)
            : _context.StaffSalaryHistory.Find(filter);
        var docs = await find
            .SortByDescending(x => x.EffectiveFrom).ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);
        return docs.GroupBy(x => x.UserId).Select(group => ToDomain(group.First())).ToArray();
    }

    public async Task<StaffSalaryRecord?> GetCurrentAsync(
        Guid userId, DateOnly asOf, CancellationToken cancellationToken)
    {
        var filter = Builders<StaffSalaryHistoryDocument>.Filter.And(
            Builders<StaffSalaryHistoryDocument>.Filter.Eq(x => x.UserId, userId),
            Builders<StaffSalaryHistoryDocument>.Filter.Lte(x => x.EffectiveFrom, asOf));
        var doc = _sessionAccessor.Current is { } session
            ? await _context.StaffSalaryHistory.Find(session, filter)
                .SortByDescending(x => x.EffectiveFrom).ThenBy(x => x.Id)
                .FirstOrDefaultAsync(cancellationToken)
            : await _context.StaffSalaryHistory.Find(filter)
                .SortByDescending(x => x.EffectiveFrom).ThenBy(x => x.Id)
                .FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : ToDomain(doc);
    }

    public async Task AddAsync(StaffSalaryRecord record, CancellationToken cancellationToken)
    {
        var doc = ToDocument(record);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.StaffSalaryHistory.InsertOneAsync(session, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.StaffSalaryHistory.InsertOneAsync(doc, cancellationToken: cancellationToken);
    }

    public async Task UpdateAsync(StaffSalaryRecord record, CancellationToken cancellationToken)
    {
        var doc = ToDocument(record);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.StaffSalaryHistory.ReplaceOneAsync(
                session, x => x.Id == record.Id, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.StaffSalaryHistory.ReplaceOneAsync(
            x => x.Id == record.Id, doc, cancellationToken: cancellationToken);
    }

    private static StaffSalaryRecord ToDomain(StaffSalaryHistoryDocument x) =>
        new(x.Id, x.UserId, x.BaseSalary, x.EffectiveFrom, x.EffectiveTo, x.Note,
            x.CreatedAt, x.CreatedBy, x.UpdatedAt, x.UpdatedBy);

    private static StaffSalaryHistoryDocument ToDocument(StaffSalaryRecord x) => new()
    {
        Id = x.Id,
        UserId = x.UserId,
        BaseSalary = x.BaseSalary,
        EffectiveFrom = x.EffectiveFrom,
        EffectiveTo = x.EffectiveTo,
        Note = x.Note,
        CreatedAt = x.CreatedAt,
        CreatedBy = x.CreatedBy,
        UpdatedAt = x.UpdatedAt,
        UpdatedBy = x.UpdatedBy
    };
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

    public async Task<IReadOnlyList<StaffBonus>> ListByPeriodAsync(string period, CancellationToken cancellationToken)
    {
        var filter = Builders<StaffBonusDocument>.Filter.Eq(x => x.Period, period);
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
            await _context.StaffBonuses.ReplaceOneAsync(
                session, x => x.Id == bonus.Id, doc, cancellationToken: cancellationToken);
            return;
        }
        await _context.StaffBonuses.ReplaceOneAsync(
            x => x.Id == bonus.Id, doc, cancellationToken: cancellationToken);
    }

    private static StaffBonus ToDomain(StaffBonusDocument x) =>
        new(x.Id, x.UserId, x.Period, x.Amount, x.Category, x.Reason, x.AwardedAt, x.Status,
            x.CreatedAt, x.CreatedBy, x.UpdatedAt,
            x.ApprovedAt, x.ApprovedBy, x.PaidAt, x.PaidBy,
            x.VoidReason, x.VoidedAt, x.VoidedBy);

    private static StaffBonusDocument ToDocument(StaffBonus x) => new()
    {
        Id = x.Id,
        UserId = x.UserId,
        Period = x.Period,
        Amount = x.Amount,
        Category = x.Category,
        Reason = x.Reason,
        AwardedAt = x.AwardedAt,
        Status = x.Status,
        CreatedAt = x.CreatedAt,
        CreatedBy = x.CreatedBy,
        UpdatedAt = x.UpdatedAt,
        ApprovedAt = x.ApprovedAt,
        ApprovedBy = x.ApprovedBy,
        PaidAt = x.PaidAt,
        PaidBy = x.PaidBy,
        VoidReason = x.VoidReason,
        VoidedAt = x.VoidedAt,
        VoidedBy = x.VoidedBy
    };
}

public sealed class MongoPayrollPeriodRepository : IPayrollPeriodRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoPayrollPeriodRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<PayrollPeriod?> GetAsync(string period, CancellationToken cancellationToken)
    {
        var filter = Builders<PayrollPeriodDocument>.Filter.Eq(x => x.Period, period);
        var doc = _sessionAccessor.Current is { } session
            ? await _context.PayrollPeriods.Find(session, filter).FirstOrDefaultAsync(cancellationToken)
            : await _context.PayrollPeriods.Find(filter).FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : ToDomain(doc);
    }

    public async Task<IReadOnlyList<PayrollPeriod>> ListAllAsync(CancellationToken cancellationToken)
    {
        var find = _sessionAccessor.Current is { } session
            ? _context.PayrollPeriods.Find(session, Builders<PayrollPeriodDocument>.Filter.Empty)
            : _context.PayrollPeriods.Find(Builders<PayrollPeriodDocument>.Filter.Empty);
        var docs = await find.SortByDescending(x => x.Period).ToListAsync(cancellationToken);
        return docs.Select(ToDomain).ToArray();
    }

    public async Task UpsertAsync(PayrollPeriod period, CancellationToken cancellationToken)
    {
        var doc = ToDocument(period);
        var filter = Builders<PayrollPeriodDocument>.Filter.Eq(x => x.Period, period.Period);
        var options = new ReplaceOptions { IsUpsert = true };
        if (_sessionAccessor.Current is { } session)
        {
            await _context.PayrollPeriods.ReplaceOneAsync(session, filter, doc, options, cancellationToken);
            return;
        }
        await _context.PayrollPeriods.ReplaceOneAsync(filter, doc, options, cancellationToken);
    }

    public async Task ReplaceItemsAsync(
        string period, IEnumerable<PayrollItem> items, CancellationToken cancellationToken)
    {
        var docs = items.Select(ToDocument).ToArray();
        var filter = Builders<PayrollItemDocument>.Filter.Eq(x => x.Period, period);
        if (_sessionAccessor.Current is { } session)
        {
            await _context.PayrollItems.DeleteManyAsync(session, filter, cancellationToken: cancellationToken);
            if (docs.Length > 0)
            {
                await _context.PayrollItems.InsertManyAsync(session, docs, cancellationToken: cancellationToken);
            }
            return;
        }
        await _context.PayrollItems.DeleteManyAsync(filter, cancellationToken: cancellationToken);
        if (docs.Length > 0)
        {
            await _context.PayrollItems.InsertManyAsync(docs, cancellationToken: cancellationToken);
        }
    }

    public async Task<IReadOnlyList<PayrollItem>> GetItemsAsync(string period, CancellationToken cancellationToken)
    {
        var filter = Builders<PayrollItemDocument>.Filter.Eq(x => x.Period, period);
        var find = _sessionAccessor.Current is { } session
            ? _context.PayrollItems.Find(session, filter)
            : _context.PayrollItems.Find(filter);
        var docs = await find
            .SortBy(x => x.FullName).ThenBy(x => x.UserId)
            .ToListAsync(cancellationToken);
        return docs.Select(ToDomain).ToArray();
    }

    private static PayrollPeriod ToDomain(PayrollPeriodDocument x) =>
        new(x.Period, x.Status, x.TotalSalary, x.TotalBonus, x.TotalNetPay, x.ItemCount,
            x.GeneratedAt, x.GeneratedBy, x.LockedAt, x.LockedBy, x.PaidAt, x.PaidBy,
            x.CreatedAt, x.UpdatedAt);

    private static PayrollPeriodDocument ToDocument(PayrollPeriod x) => new()
    {
        Period = x.Period,
        Status = x.Status,
        TotalSalary = x.TotalSalary,
        TotalBonus = x.TotalBonus,
        TotalNetPay = x.TotalNetPay,
        ItemCount = x.ItemCount,
        GeneratedAt = x.GeneratedAt,
        GeneratedBy = x.GeneratedBy,
        LockedAt = x.LockedAt,
        LockedBy = x.LockedBy,
        PaidAt = x.PaidAt,
        PaidBy = x.PaidBy,
        CreatedAt = x.CreatedAt,
        UpdatedAt = x.UpdatedAt
    };

    private static PayrollItem ToDomain(PayrollItemDocument x) =>
        new(x.Id, x.Period, x.UserId, x.FullName, x.Email, x.BaseSalary, x.TotalBonus, x.NetPay,
            x.Items.Select(item => new PayrollItemBonus(
                item.BonusId, item.Amount, item.Category, item.Reason, item.AwardedAt)).ToArray(),
            x.ComputedAt);

    private static PayrollItemDocument ToDocument(PayrollItem x) => new()
    {
        Id = x.Id,
        Period = x.Period,
        UserId = x.UserId,
        FullName = x.FullName,
        Email = x.Email,
        BaseSalary = x.BaseSalary,
        TotalBonus = x.TotalBonus,
        NetPay = x.NetPay,
        Items = x.Bonuses.Select(item => new PayrollItemBonusDocument
        {
            BonusId = item.BonusId,
            Amount = item.Amount,
            Category = item.Category,
            Reason = item.Reason,
            AwardedAt = item.AwardedAt
        }).ToArray(),
        ComputedAt = x.ComputedAt
    };
}
