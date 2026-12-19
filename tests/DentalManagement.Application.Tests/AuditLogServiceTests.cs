using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Identity;
using Xunit;

namespace DentalManagement.Application.Tests;

public sealed class AuditLogServiceTests
{
    [Fact]
    public async Task ScopesQueryToCurrentClinicAndResolvesActorIdentity()
    {
        var clinicId = Guid.NewGuid();
        var otherClinicId = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var roleId = Guid.NewGuid();
        var otherRoleId = Guid.NewGuid();
        var entry = new AuditEntry(Guid.NewGuid(), DateTimeOffset.UtcNow, actorId, "127.0.0.1",
            "patient.read_detail", "patient", Guid.NewGuid(), null, null, null, clinicId)
        {
            EntityName = "Nguyễn An",
            PatientCode = "BN-000007"
        };
        var actor = new User(actorId, "an@clinic.vn", "BS. An", "hash");
        actor.AssignRole(roleId, clinicId, null, DateTimeOffset.UtcNow);
        actor.AssignRole(otherRoleId, otherClinicId, null, DateTimeOffset.UtcNow);
        var audit = new FakeAuditRepository(new PagedResult<AuditEntry>([entry], 1, 20, 1));
        var users = new FakeUserRepository(actorId, actor);
        var roles = new FakeRoleRepository(
            new Role(roleId, "Doctor", "Bác sĩ điều trị"),
            new Role(otherRoleId, "Receptionist", "Lễ tân phòng khám"));
        var clinics = new FakeClinicRepository(
            new Clinic(clinicId, "Nha khoa Trung tâm", "123 Nguyễn Trãi"),
            new Clinic(otherClinicId, "Nha khoa Chi nhánh 2", "456 Lê Lợi"));
        var log = new AuditLogService(audit, users, roles, clinics, new FakeCurrentUser(clinicId, canReadPatients: true));

        var result = await log.ListForClinicAsync(new PagedQuery(1, 20), null, null, null, CancellationToken.None);

        Assert.Equal(clinicId, audit.LastClinicId);
        Assert.NotNull(audit.LastActorIds);
        Assert.Contains(actorId, audit.LastActorIds!);
        var item = Assert.Single(result.Items);
        Assert.Equal("Nguyễn An", item.PatientName);
        Assert.Equal("BN-000007", item.PatientCode);
        Assert.Equal("BS. An", item.ActorName);
        Assert.Equal("an@clinic.vn", item.ActorEmail);
        Assert.Equal(["Doctor"], item.ActorRoles);
        Assert.Equal("Doctor", Assert.Single(result.Roles, role => role.Id == roleId).Name);
        Assert.Equal("Nha khoa Trung tâm", Assert.Single(result.Clinics, clinic => clinic.Id == clinicId).Name);
    }

    [Theory]
    [InlineData(false, true, "patient")]
    [InlineData(true, false, "patient")]
    [InlineData(true, true, "staff")]
    public async Task OnlyShowsPatientsInScope(bool canRead, bool sameClinic, string entity)
    {
        var clinicId = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var entry = new AuditEntry(Guid.NewGuid(), DateTimeOffset.UtcNow, actorId, null,
            "portal.lock", entity, Guid.NewGuid(), null, null, null, sameClinic ? clinicId : Guid.NewGuid())
        {
            EntityName = "Nguyễn An",
            PatientCode = "BN-000007"
        };
        var log = new AuditLogService(new FakeAuditRepository(new PagedResult<AuditEntry>([entry], 1, 20, 1)),
            new FakeUserRepository(actorId, new User(actorId, "an@clinic.vn", "BS. An", "hash")),
            new FakeRoleRepository(), new FakeClinicRepository(), new FakeCurrentUser(clinicId, canRead));

        var result = await log.ListForClinicAsync(new PagedQuery(1, 20), null, null, null, CancellationToken.None);

        var item = Assert.Single(result.Items);
        Assert.Null(item.PatientName);
        Assert.Null(item.PatientCode);
        if (entity == "patient") Assert.Null(item.EntityName);
    }

    [Fact]
    public async Task ShowsTheTargetRatherThanTheActorAndKeepsDeletedRoleNames()
    {
        var clinic = Guid.NewGuid();
        var actor = new User(Guid.NewGuid(), "actor@example.org", "Người thao tác", "hash");
        AuditEntry Entry(string entity, string? name, string? before = null) =>
            new(Guid.NewGuid(), DateTimeOffset.UtcNow, actor.Id, null, "test", entity,
                Guid.NewGuid(), null, before, null, clinic) { EntityName = name };
        AuditEntry[] entries =
        [
            Entry("staff", "Nhân viên khác"),
            Entry("clinic", "Chi nhánh 2"),
            Entry("role", null, """{"Name":"Lễ tân"}"""),
            Entry("treatment_progress", "Tên bệnh nhân"),
            Entry("payroll_period", null, """{"Period":"2026-12"}"""),
            Entry("receipt", null, "invalid JSON")
        ];
        var log = new AuditLogService(new FakeAuditRepository(new PagedResult<AuditEntry>(entries, 1, 20, entries.Length)),
            new FakeUserRepository(actor.Id, actor), new FakeRoleRepository(), new FakeClinicRepository(),
            new FakeCurrentUser(clinic));
        var page = await log.ListForClinicAsync(new PagedQuery(1, 20), null, null, null, CancellationToken.None);

        Assert.All(page.Items, item => Assert.Equal(actor.FullName, item.ActorName));
        Assert.Equal("Nhân viên khác", page.Items[0].EntityName);
        Assert.Equal("Chi nhánh 2", page.Items[1].EntityName);
        Assert.Equal("Lễ tân", page.Items[2].EntityName);
        Assert.Null(page.Items[3].EntityName);
        Assert.Equal("2026-12", page.Items[4].EntityName);
        Assert.Null(page.Items[5].EntityName);
    }

    [Fact]
    public async Task AdminListHasNoClinicScopeAndResolvesActorRole()
    {
        var clinicId = Guid.NewGuid();
        var roleId = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var entry = new AuditEntry(Guid.NewGuid(), DateTimeOffset.UtcNow, actorId, null,
            "role.update", "role", Guid.NewGuid(), null, null, null, null);
        var actor = new User(actorId, "admin@clinic.vn", "Quản trị viên", "hash");
        actor.AssignRole(roleId, null, null, DateTimeOffset.UtcNow);
        var audit = new FakeAuditRepository(new PagedResult<AuditEntry>([entry], 1, 20, 1));
        var log = new AuditLogService(audit, new FakeUserRepository(actorId, actor),
            new FakeRoleRepository(new Role(roleId, "SuperAdmin")),
            new FakeClinicRepository(new Clinic(clinicId, "Nha khoa Trung tâm", "123 Nguyễn Trãi")),
            new FakeCurrentUser(Guid.NewGuid()));

        var result = await log.ListAllAsync(new PagedQuery(1, 20), actorId, null, null, null, CancellationToken.None);

        Assert.Null(audit.LastClinicId);
        Assert.Null(audit.LastActorIds);
        var item = Assert.Single(result.Items);
        Assert.Equal("Quản trị viên", item.ActorName);
        Assert.Equal(["SuperAdmin"], item.ActorRoles);
    }

    private sealed class FakeAuditRepository(PagedResult<AuditEntry> page) : IAuditRepository
    {
        public Guid? LastClinicId { get; private set; }
        public IReadOnlyCollection<Guid>? LastActorIds { get; private set; }

        public Task AppendAsync(AuditEntry entry, CancellationToken ct) => Task.CompletedTask;

        public Task<PagedResult<AuditEntry>> ListAsync(PagedQuery paged, Guid? actorId, string? operation,
            DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct,
            Guid? clinicId = null, IReadOnlyCollection<Guid>? actorIds = null)
        {
            LastClinicId = clinicId;
            LastActorIds = actorIds;
            return Task.FromResult(page);
        }

        public Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<SecurityAuditAlert>>([]);
    }

    private sealed class FakeUserRepository(Guid clinicActorId, User actor) : IUserRepository
    {
        public Task<User?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
            Task.FromResult<User?>(id == actor.Id ? actor : null);

        public Task<IReadOnlyList<User>> GetByIdsAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<User>>(ids.Contains(actor.Id) ? [actor] : []);

        public Task<IReadOnlyList<Guid>> ListIdsByClinicAsync(Guid clinicId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Guid>>([clinicActorId]);

        public Task<User?> GetByEmailAsync(string email, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<bool> ExistsByEmailAsync(string email, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<PagedResult<User>> ListAsync(PagedQuery page, string? search, Guid? clinicId, Guid? roleId,
            bool? isActive, CancellationToken ct) => throw new NotSupportedException();

        public Task AddAsync(User user, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task UpdateLoginStateAsync(User user, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task UpdateAsync(User user, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task<bool> AnyWithRoleAsync(Guid roleId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }

    private sealed class FakeRoleRepository(params Role[] items) : IRoleRepository
    {
        public Task<Role?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
            Task.FromResult(items.SingleOrDefault(role => role.Id == id));

        public Task<IReadOnlyList<Role>> GetByIdsAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Role>>(items.Where(role => ids.Contains(role.Id)).ToArray());

        public Task<Role?> GetByNameAsync(string name, CancellationToken cancellationToken = default) =>
            Task.FromResult(items.SingleOrDefault(role => role.Name == name));

        public Task<IReadOnlyList<Role>> GetAllAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<Role>>(items);

        public Task AddAsync(Role role, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task UpdateAsync(Role role, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public Task DeleteAsync(Role role, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }

    private sealed class FakeClinicRepository(params Clinic[] items) : IClinicRepository
    {
        public Task<Clinic?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(items.SingleOrDefault(clinic => clinic.Id == id));

        public Task<IReadOnlyList<Clinic>> GetAllAsync(bool activeOnly, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Clinic>>(items);

        public Task<PagedResult<Clinic>> GetPagedAsync(int page, int pageSize, string? searchTerm, bool? activeOnly,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<bool> NameExistsAsync(string name, Guid? excludeId, CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task AddAsync(Clinic clinic, CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task ReplaceAsync(Clinic clinic, CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task DeleteAsync(Guid id, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }

    private sealed class FakeCurrentUser(Guid clinicId, bool canReadPatients = false) : ICurrentUser
    {
        public Guid? UserId => Guid.NewGuid();
        public string? Email => "tester@clinic.vn";
        public Guid? ClinicId => clinicId;
        public bool IsAuthenticated => true;
        public IReadOnlyList<string> Roles => ["ClinicAdmin"];
        public IReadOnlyList<string> Permissions => canReadPatients ? ["audit.read", "patients.read"] : ["audit.read"];
        public bool HasPermission(string permission) => Permissions.Contains(permission);
    }
}
