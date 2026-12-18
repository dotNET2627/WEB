using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Common;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Identity;
using Xunit;

namespace DentalManagement.Application.Tests;

public sealed class StaffAdministrationRoleTests
{
    [Fact]
    public async Task UpdateRoleAsync_AllowsSystemRoles_ButProtectsSuperAdmin()
    {
        var doctor = new Role(Guid.NewGuid(), "Doctor", "Bác sĩ điều trị", isSystem: true);
        doctor.SetPermissions(["patients.read"]);
        var superAdmin = new Role(Guid.NewGuid(), "SuperAdmin", "Quản trị viên", isSystem: true);
        superAdmin.SetPermissions(DefaultPermissions.All);
        var audits = new FakeAudits();
        var service = new StaffAdministration(
            new FakeUsers(), new FakeRoles(doctor, superAdmin), new UnusedClinics(), audits,
            new UnusedHasher(), new FakeCurrentUser(), new FakeClock(), new FakeTransactions());

        var updated = await service.UpdateRoleAsync(doctor.Id,
            new UpdateStaffRole("Doctor", "Bác sĩ điều trị", ["patients.read", "patients.create"], "Bổ sung quyền"),
            "127.0.0.1", CancellationToken.None);
        Assert.True(updated.IsSuccess);
        Assert.Equal("Doctor", doctor.Name);
        Assert.Contains("patients.create", doctor.Permissions);
        Assert.Single(audits.Entries);

        var locked = await service.UpdateRoleAsync(superAdmin.Id,
            new UpdateStaffRole("SuperAdmin", "Quản trị viên", ["patients.read"], "Thử sửa"),
            "127.0.0.1", CancellationToken.None);
        Assert.True(locked.IsFailure);
        Assert.Equal("role.protected", locked.Error!.Code);
    }

    [Fact]
    public async Task DeleteRoleAsync_ChecksAssignments_AndDeletesUnusedSystemRole()
    {
        var doctor = new Role(Guid.NewGuid(), "Doctor", "Bác sĩ điều trị", isSystem: true);
        doctor.SetPermissions(["patients.read"]);
        var receptionist = new Role(Guid.NewGuid(), "Receptionist", "Lễ tân phòng khám", isSystem: true);
        receptionist.SetPermissions(["patients.read"]);
        var superAdmin = new Role(Guid.NewGuid(), "SuperAdmin", "Quản trị viên", isSystem: true);
        superAdmin.SetPermissions(DefaultPermissions.All);
        var roles = new FakeRoles(doctor, receptionist, superAdmin);
        var audits = new FakeAudits();
        var service = new StaffAdministration(
            new FakeUsers(doctor.Id), roles, new UnusedClinics(), audits,
            new UnusedHasher(), new FakeCurrentUser(), new FakeClock(), new FakeTransactions());

        var inUse = await service.DeleteRoleAsync(doctor.Id, new DeleteStaffRole("Thử xóa vai trò đang gán"), "127.0.0.1", CancellationToken.None);
        Assert.True(inUse.IsFailure);
        Assert.Equal("role.in_use", inUse.Error!.Code);
        Assert.Empty(roles.Deleted);
        Assert.Empty(audits.Entries);

        var deleted = await service.DeleteRoleAsync(receptionist.Id, new DeleteStaffRole("Xóa vai trò chưa gán"), "127.0.0.1", CancellationToken.None);
        Assert.True(deleted.IsSuccess);
        Assert.Contains(receptionist, roles.Deleted);
        Assert.Single(audits.Entries);

        var protectedResult = await service.DeleteRoleAsync(superAdmin.Id, new DeleteStaffRole("Thử xóa SuperAdmin"), "127.0.0.1", CancellationToken.None);
        Assert.True(protectedResult.IsFailure);
        Assert.Equal("role.protected", protectedResult.Error!.Code);
    }

    private sealed class FakeRoles(params Role[] roles) : IRoleRepository
    {
        public List<Role> Deleted { get; } = [];
        public Task<Role?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
            Task.FromResult(roles.SingleOrDefault(role => role.Id == id));
        public Task<IReadOnlyList<Role>> GetByIdsAsync(IEnumerable<Guid> ids, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyList<Role>>(roles.Where(role => ids.Contains(role.Id)).ToArray());
        public Task<Role?> GetByNameAsync(string name, CancellationToken ct = default) =>
            Task.FromResult(roles.SingleOrDefault(role => role.Name == name));
        public Task<IReadOnlyList<Role>> GetAllAsync(CancellationToken ct = default) => Task.FromResult<IReadOnlyList<Role>>(roles);
        public Task AddAsync(Role role, CancellationToken ct = default) => Task.CompletedTask;
        public Task UpdateAsync(Role role, CancellationToken ct = default) => Task.CompletedTask;
        public Task DeleteAsync(Role role, CancellationToken ct = default) { Deleted.Add(role); return Task.CompletedTask; }
    }

    private sealed class FakeAudits : IAuditRepository
    {
        public List<AuditEntry> Entries { get; } = [];
        public Task AppendAsync(AuditEntry entry, CancellationToken ct) { Entries.Add(entry); return Task.CompletedTask; }
        public Task<PagedResult<AuditEntry>> ListAsync(PagedQuery page, Guid? actorId, string? operation,
            DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct, Guid? clinicId = null,
            IReadOnlyCollection<Guid>? clinicActorIds = null) => throw new NotSupportedException();
        public Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct) =>
            throw new NotSupportedException();
    }

    private sealed class FakeTransactions : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);
    }

    private sealed class FakeCurrentUser : ICurrentUser
    {
        public Guid? UserId => Guid.NewGuid();
        public string? Email => "admin@clinic.vn";
        public Guid? ClinicId => null;
        public bool IsAuthenticated => true;
        public IReadOnlyList<string> Roles => ["SuperAdmin"];
        public IReadOnlyList<string> Permissions => DefaultPermissions.All;
        public bool HasPermission(string permission) => true;
    }

    private sealed class FakeClock : IClock
    {
        public DateTimeOffset UtcNow { get; } = DateTimeOffset.UtcNow;
    }

    private sealed class UnusedHasher : IPasswordHasher
    {
        public string Hash(string password) => throw new NotSupportedException();
        public bool Verify(string password, string passwordHash) => throw new NotSupportedException();
        public void PerformDummyVerification() => throw new NotSupportedException();
    }

    private sealed class FakeUsers(params Guid[] assignedRoleIds) : IUserRepository
    {
        public Task<User?> GetByIdAsync(Guid id, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<User>> GetByIdsAsync(IEnumerable<Guid> ids, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<User?> GetByEmailAsync(string email, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<bool> ExistsByEmailAsync(string email, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<PagedResult<User>> ListAsync(PagedQuery page, string? search, Guid? clinicId, Guid? roleId,
            bool? isActive, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<Guid>> ListIdsByClinicAsync(Guid clinicId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task AddAsync(User user, CancellationToken ct = default) => throw new NotSupportedException();
        public Task UpdateLoginStateAsync(User user, CancellationToken ct = default) => throw new NotSupportedException();
        public Task UpdateAsync(User user, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<bool> AnyWithRoleAsync(Guid roleId, CancellationToken ct = default) =>
            Task.FromResult(assignedRoleIds.Contains(roleId));
    }

    private sealed class UnusedClinics : IClinicRepository
    {
        public Task<Clinic?> GetByIdAsync(Guid id, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<Clinic>> GetAllAsync(bool activeOnly, CancellationToken ct) => throw new NotSupportedException();
        public Task<PagedResult<Clinic>> GetPagedAsync(int page, int pageSize, string? searchTerm, bool? activeOnly,
            CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> NameExistsAsync(string name, Guid? excludeId, CancellationToken ct) => throw new NotSupportedException();
        public Task AddAsync(Clinic clinic, CancellationToken ct) => throw new NotSupportedException();
        public Task ReplaceAsync(Clinic clinic, CancellationToken ct) => throw new NotSupportedException();
        public Task DeleteAsync(Guid id, CancellationToken ct) => throw new NotSupportedException();
    }
}
