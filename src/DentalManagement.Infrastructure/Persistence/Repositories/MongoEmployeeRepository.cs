using System.Text.RegularExpressions;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoEmployeeRepository(MongoDatabaseContext db, MongoSessionAccessor sessions) : IEmployeeRepository
{
    internal const string Collection = "employeeProfiles";
    private IMongoCollection<EmployeeProfile> Profiles => db.Database.GetCollection<EmployeeProfile>(Collection);
    private IClientSessionHandle Session => sessions.Current ?? throw new InvalidOperationException("A transaction is required.");

    public async Task<PagedResult<EmployeeProfile>> ListAsync(
        Guid clinicId, PagedQuery page, string? search, bool? active, CancellationToken ct)
    {
        var f = Builders<EmployeeProfile>.Filter;
        var filter = f.Eq(x => x.ClinicId, clinicId);
        if (active.HasValue) filter &= f.Eq(x => x.IsActive, active.Value);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var pattern = new BsonRegularExpression(Regex.Escape(search), "i");
            var digits = Regex.Replace(search, @"[\s().-]", "");
            var phone = new BsonRegularExpression(Regex.Escape(digits.Length == 0 ? search : digits));
            filter &= f.Regex(x => x.FullName, pattern) | f.Regex(x => x.Position, pattern) | f.Regex(x => x.Phone, phone);
        }

        var count = await Profiles.CountDocumentsAsync(filter, cancellationToken: ct);
        var rows = await Profiles.Find(filter).SortByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
            .Skip((page.NormalizedPage - 1) * page.NormalizedPageSize).Limit(page.NormalizedPageSize).ToListAsync(ct);
        return new(rows, page.NormalizedPage, page.NormalizedPageSize, count);
    }

    public async Task<EmployeeProfile?> FindAsync(Guid clinicId, Guid id, CancellationToken ct) =>
        await Profiles.Find(Session, e => e.ClinicId == clinicId && e.Id == id).FirstOrDefaultAsync(ct);

    public Task AddAsync(EmployeeProfile employee, CancellationToken ct) =>
        Profiles.InsertOneAsync(Session, employee, cancellationToken: ct);

    public Task UpdateAsync(EmployeeProfile employee, CancellationToken ct) =>
        Profiles.ReplaceOneAsync(Session, e => e.ClinicId == employee.ClinicId && e.Id == employee.Id, employee, cancellationToken: ct);
}
