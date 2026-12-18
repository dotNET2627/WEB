using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Identity;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoUserRepository : IUserRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoUserRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<User?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var query = _sessionAccessor.Current is { } session
            ? _context.Users.Find(session, item => item.Id == id)
            : _context.Users.Find(item => item.Id == id);
        var document = await query.FirstOrDefaultAsync(cancellationToken);

        return document is null ? null : UserDocumentMapper.ToDomain(document);
    }

    public async Task<IReadOnlyList<User>> GetByIdsAsync(
        IEnumerable<Guid> ids,
        CancellationToken cancellationToken = default)
    {
        var idList = ids.ToList();
        if (idList.Count == 0) return [];

        var filter = Builders<Documents.UserDocument>.Filter.In(d => d.Id, idList);
        var documents = await _context.Users.Find(filter).ToListAsync(cancellationToken);
        return documents.Select(UserDocumentMapper.ToDomain).ToList();
    }

    public async Task<User?> GetByEmailAsync(string email, CancellationToken cancellationToken = default)
    {
        var normalizedEmail = email.Trim().ToLowerInvariant();
        var document = await _context.Users
            .Find(d => d.Email == normalizedEmail)
            .FirstOrDefaultAsync(cancellationToken);

        return document is null ? null : UserDocumentMapper.ToDomain(document);
    }

    public Task<bool> ExistsByEmailAsync(string email, CancellationToken cancellationToken = default)
    {
        var normalizedEmail = email.Trim().ToLowerInvariant();
        return _context.Users
            .Find(d => d.Email == normalizedEmail)
            .AnyAsync(cancellationToken);
    }

    public async Task AddAsync(User user, CancellationToken cancellationToken = default)
    {
        var document = UserDocumentMapper.ToDocument(user);

        try
        {
            if (_sessionAccessor.Current is { } session)
                await _context.Users.InsertOneAsync(session, document, cancellationToken: cancellationToken);
            else
                await _context.Users.InsertOneAsync(document, cancellationToken: cancellationToken);
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(exception);
        }
    }

    public async Task<PagedResult<User>> ListAsync(
        PagedQuery page, string? search, Guid? clinicId, Guid? roleId, bool? isActive, CancellationToken ct)
    {
        var builder = Builders<UserDocument>.Filter;
        var filter = builder.Empty;
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = new BsonRegularExpression(System.Text.RegularExpressions.Regex.Escape(search.Trim()), "i");
            filter &= builder.Regex(user => user.FullName, term) | builder.Regex(user => user.Email, term);
        }
        if (clinicId.HasValue || roleId.HasValue)
            filter &= builder.ElemMatch(user => user.Assignments, assignment =>
                (!clinicId.HasValue || assignment.ClinicId == clinicId) && (!roleId.HasValue || assignment.RoleId == roleId));
        if (isActive.HasValue)
            filter &= builder.Eq(user => user.IsActive, isActive.Value);

        var count = await _context.Users.CountDocumentsAsync(filter, cancellationToken: ct);
        var list = await _context.Users.Find(filter).SortBy(user => user.FullName).ThenBy(user => user.Id)
            .Skip((page.Page - 1) * page.PageSize).Limit(page.PageSize).ToListAsync(ct);
        return new(list.Select(UserDocumentMapper.ToDomain).ToArray(), page.Page, page.PageSize, count);
    }

    public async Task<IReadOnlyList<Guid>> ListIdsByClinicAsync(Guid clinicId, CancellationToken cancellationToken = default)
    {
        var filter = Builders<UserDocument>.Filter.ElemMatch(user => user.Assignments,
            assignment => assignment.ClinicId == clinicId);
        return await _context.Users.Find(filter).Project(user => user.Id).ToListAsync(cancellationToken);
    }

    public async Task UpdateLoginStateAsync(User user, CancellationToken cancellationToken = default)
    {
        var builder = Builders<UserDocument>.Filter;
        var version = builder.Eq(item => item.SessionVersion, user.SessionVersion);
        if (user.SessionVersion == 0)
            version |= builder.Exists(item => item.SessionVersion, false);
        var filter = builder.Eq(item => item.Id, user.Id) & builder.Eq(item => item.IsActive, true) & version;
        var update = Builders<UserDocument>.Update.Set(item => item.AccessFailedCount, user.AccessFailedCount)
            .Set(item => item.LockoutEnd, user.LockoutEnd).Set(item => item.UpdatedAt, user.UpdatedAt);
        await _context.Users.UpdateOneAsync(filter, update, cancellationToken: cancellationToken);
    }

    public Task<bool> AnyWithRoleAsync(Guid roleId, CancellationToken cancellationToken = default)
    {
        var filter = Builders<UserDocument>.Filter.ElemMatch(
            user => user.Assignments, assignment => assignment.RoleId == roleId);
        return _context.Users.Find(filter).AnyAsync(cancellationToken);
    }

    public async Task UpdateAsync(User user, CancellationToken cancellationToken = default)
    {
        var document = UserDocumentMapper.ToDocument(user);

        try
        {
            if (_sessionAccessor.Current is { } session)
            {
                await _context.Users.ReplaceOneAsync(session, d => d.Id == user.Id, document, cancellationToken: cancellationToken);
                return;
            }

            await _context.Users.ReplaceOneAsync(d => d.Id == user.Id, document, cancellationToken: cancellationToken);
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicateIdentityException(exception);
        }
    }
}
