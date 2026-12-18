using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Domain.Payroll;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoStaffSalaryRepository(MongoDatabaseContext context) : IStaffSalaryRepository
{
    public async Task<IReadOnlyList<StaffSalary>> GetByUserIdsAsync(
        IEnumerable<Guid> userIds, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().ToArray();
        if (ids.Length == 0) return [];

        var docs = await context.StaffSalaries
            .Find(Builders<StaffSalaryDocument>.Filter.In(x => x.UserId, ids))
            .ToListAsync(cancellationToken);

        return docs.Select(x => new StaffSalary(x.UserId, x.BaseSalary, x.UpdatedAt, x.UpdatedBy)).ToArray();
    }

    public async Task UpsertAsync(StaffSalary salary, CancellationToken cancellationToken)
    {
        var filter = Builders<StaffSalaryDocument>.Filter.Eq(x => x.UserId, salary.UserId);
        // Preserve _id/createdAt across ReplaceOne upserts keyed by userId.
        var existing = await context.StaffSalaries.Find(filter).FirstOrDefaultAsync(cancellationToken);
        var doc = new StaffSalaryDocument
        {
            Id = existing?.Id ?? Guid.NewGuid(),
            UserId = salary.UserId,
            BaseSalary = salary.BaseSalary,
            UpdatedBy = salary.UpdatedBy,
            CreatedAt = existing?.CreatedAt ?? salary.UpdatedAt,
            UpdatedAt = salary.UpdatedAt
        };
        await context.StaffSalaries.ReplaceOneAsync(
            filter, doc, new ReplaceOptions { IsUpsert = true }, cancellationToken);
    }
}

public sealed class MongoStaffBonusRepository(MongoDatabaseContext context) : IStaffBonusRepository
{
    public async Task<StaffBonus?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var doc = await context.StaffBonuses
            .Find(x => x.Id == id)
            .FirstOrDefaultAsync(cancellationToken);
        return doc is null ? null : ToDomain(doc);
    }

    public async Task<IReadOnlyList<StaffBonus>> ListAllAsync(CancellationToken cancellationToken)
    {
        var docs = await context.StaffBonuses
            .Find(Builders<StaffBonusDocument>.Filter.Empty)
            .SortByDescending(x => x.AwardedAt).ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);
        return docs.Select(ToDomain).ToArray();
    }

    public async Task<IReadOnlyList<StaffBonus>> ListByUserIdsAsync(
        IEnumerable<Guid> userIds, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().ToArray();
        if (ids.Length == 0) return [];

        var docs = await context.StaffBonuses
            .Find(Builders<StaffBonusDocument>.Filter.In(x => x.UserId, ids))
            .SortByDescending(x => x.AwardedAt).ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);
        return docs.Select(ToDomain).ToArray();
    }

    public Task AddAsync(StaffBonus bonus, CancellationToken cancellationToken) =>
        context.StaffBonuses.InsertOneAsync(ToDocument(bonus), cancellationToken: cancellationToken);

    public Task UpdateAsync(StaffBonus bonus, CancellationToken cancellationToken) =>
        context.StaffBonuses.ReplaceOneAsync(
            x => x.Id == bonus.Id, ToDocument(bonus), cancellationToken: cancellationToken);

    public Task DeleteAsync(Guid id, CancellationToken cancellationToken) =>
        context.StaffBonuses.DeleteOneAsync(x => x.Id == id, cancellationToken);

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
