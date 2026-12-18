using System.Net.Mail;
using System.Text.Json;
using System.Text.RegularExpressions;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Identity;

namespace DentalManagement.Application.Administration;

public sealed record StaffAssignment(Guid RoleId, Guid? ClinicId);
public sealed record StaffView(Guid Id, string Email, string FullName, bool IsActive, DateTimeOffset? LockoutEnd,
    Guid? DefaultClinicId, IReadOnlyList<StaffAssignment> Assignments, bool IsSystemAccount, string? Phone = null, string? Address = null);
public sealed record StaffRole(Guid Id, string Name, string? Description, bool IsSystem, IReadOnlyCollection<string> Permissions);
public sealed record SaveStaffAssignments(Guid DefaultClinicId, IReadOnlyList<StaffAssignment>? Assignments, string? Reason);
public sealed record CreateStaff(string? Email, string? FullName, string? Password, Guid DefaultClinicId,
    IReadOnlyList<StaffAssignment>? Assignments, string? Reason, string? Phone = null, string? Address = null);
public sealed record EditStaffProfile(string? FullName, string? Phone, string? Address, string? Reason);
public sealed record SetStaffStatus(bool? IsActive, string? Reason);
public sealed record SetRolePermissions(IReadOnlyList<string>? Permissions, string? Reason);
public sealed record CreateStaffRole(string? Name, string? Description, IReadOnlyList<string>? Permissions, string? Reason);

public sealed partial class StaffAdministration(
    IUserRepository users, IRoleRepository roles, IClinicRepository clinics, IAuditRepository audits,
    IPasswordHasher passwords, ICurrentUser actor, IClock clock, ITransactionRunner transactions)
{
    public async Task<PagedResult<StaffView>> ListAsync(PagedQuery page, string? search, Guid? clinicId, Guid? roleId, bool? active, CancellationToken ct)
    {
        var result = await users.ListAsync(page, search, clinicId, roleId, active, ct);
        return new(result.Items.Select(ToView).ToArray(), result.Page, result.PageSize, result.TotalCount);
    }

    public async Task<StaffView?> GetAsync(Guid id, CancellationToken ct)
    {
        var user = await users.GetByIdAsync(id, ct);
        return user is null ? null : ToView(user);
    }

    public async Task<IReadOnlyList<StaffRole>> GetRolesAsync(CancellationToken ct) =>
        (await roles.GetAllAsync(ct)).OrderBy(role => role.Name).Select(role =>
            new StaffRole(role.Id, role.Name, role.Description, role.IsSystem, role.Permissions)).ToArray();

    public async Task<Result<Guid>> CreateAsync(CreateStaff request, string? ip, CancellationToken ct)
    {
        var email = request.Email?.Trim();
        var fullName = request.FullName?.Trim();
        if (string.IsNullOrEmpty(email) || email.Length > 254 || !MailAddress.TryCreate(email, out var parsed) ||
            parsed.Address != email || string.IsNullOrEmpty(fullName) || fullName.Length > 120 || request.Phone?.Length > 30 || request.Address?.Length > 250 ||
            request.Password is not { Length: >= 12 and <= 128 } || string.IsNullOrWhiteSpace(request.Password) ||
            !ValidReason(request.Reason))
            return Result<Guid>.Failure("staff.invalid", "Kiểm tra tên, email, lý do và mật khẩu từ 12 đến 128 ký tự.");

        if (await users.ExistsByEmailAsync(email, ct))
            return Result<Guid>.Failure("staff.duplicate", "Email đã được sử dụng.");

        var assignments = await ValidateAssignmentsAsync(request.DefaultClinicId, request.Assignments, ct);
        if (assignments.IsFailure)
            return Result<Guid>.Failure(assignments.Error!.Code, assignments.Error.Message);

        var user = new User(Guid.NewGuid(), email, fullName, passwords.Hash(request.Password), request.DefaultClinicId);
        user.UpdateContact(fullName, request.Phone, request.Address);
        SetAssignments(user, request.DefaultClinicId, assignments.Value!);
        try
        {
            await transactions.ExecuteAsync(async token =>
            {
                await users.AddAsync(user, token);
                await LogAsync("staff.create", "staff", user.Id, request.Reason!, ip, null, SnapshotUser(user), token);
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            return Result<Guid>.Failure("staff.duplicate", "Email đã được sử dụng.");
        }
        return Result<Guid>.Success(user.Id);
    }

    public async Task<Result> SaveAssignmentsAsync(Guid id, SaveStaffAssignments request, string? ip, CancellationToken ct)
    {
        if (!ValidReason(request.Reason))
            return Result.Failure("staff.invalid", "Nhập lý do thay đổi, tối đa 500 ký tự.");
        var assignments = await ValidateAssignmentsAsync(request.DefaultClinicId, request.Assignments, ct);
        if (assignments.IsFailure) return assignments;
        return await UpdateStaffAsync(id, "staff.assignments", request.Reason!, ip,
            user => SetAssignments(user, request.DefaultClinicId, assignments.Value!), ct);
    }

    public Task<Result> EditProfileAsync(Guid id, EditStaffProfile request, string? ip, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.FullName) || request.FullName.Length > 120 ||
            request.Phone?.Length > 30 || request.Address?.Length > 250)
            return Task.FromResult(Result.Failure("staff.invalid", "Kiểm tra họ tên, điện thoại và địa chỉ."));
        return UpdateStaffAsync(id, "staff.profile", request.Reason, ip,
            user => user.UpdateContact(request.FullName, request.Phone, request.Address), ct);
    }

    public Task<Result> SetStatusAsync(Guid id, SetStaffStatus request, string? ip, CancellationToken ct)
    {
        if (request.IsActive is not { } active)
            return Task.FromResult(Result.Failure("staff.invalid", "Chọn trạng thái tài khoản."));

        return UpdateStaffAsync(id, active ? "staff.activate" : "staff.deactivate", request.Reason, ip,
            user => { if (active) user.Activate(); else user.Deactivate(); }, ct);
    }

    public Task<Result> UnlockAsync(Guid id, string? reason, string? ip, CancellationToken ct) =>
        UpdateStaffAsync(id, "staff.unlock", reason, ip, user => user.RecordSuccessfulLogin(), ct);

    public async Task<Result<Guid>> CreateRoleAsync(CreateStaffRole request, string? ip, CancellationToken ct)
    {
        var name = request.Name?.Trim().ToLowerInvariant() ?? "";
        if (!RoleNamePattern().IsMatch(name) || name is "superadmin" or "patient" || request.Description?.Length > 200 ||
            !ValidPermissions(request.Permissions) || !ValidReason(request.Reason))
            return Result<Guid>.Failure("role.invalid", "Kiểm tra mã vai trò, quyền và lý do thay đổi.");
        if ((await roles.GetAllAsync(ct)).Any(role => role.Name.Equals(name, StringComparison.OrdinalIgnoreCase)))
            return Result<Guid>.Failure("role.duplicate", "Mã vai trò đã được sử dụng.");

        var role = new Role(Guid.NewGuid(), name, request.Description);
        role.SetPermissions(request.Permissions!);
        try
        {
            await transactions.ExecuteAsync(async token =>
            {
                await roles.AddAsync(role, token);
                await LogAsync("role.create", "role", role.Id, request.Reason!, ip, null, SnapshotRole(role), token);
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            return Result<Guid>.Failure("role.duplicate", "Mã vai trò đã được sử dụng.");
        }
        return Result<Guid>.Success(role.Id);
    }

    public Task<Result> SavePermissionsAsync(Guid id, SetRolePermissions request, string? ip, CancellationToken ct)
    {
        if (!ValidPermissions(request.Permissions) || !ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("role.invalid", "Kiểm tra danh sách quyền và lý do thay đổi."));

        return transactions.ExecuteAsync(async token =>
        {
            var role = await roles.GetByIdAsync(id, token);
            if (role is null) return Result.Failure("role.not_found", "Không tìm thấy vai trò.");
            if (role.IsSystem || role.Name.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase))
                return Result.Failure("role.protected", "Vai trò hệ thống được bảo vệ.");

            var before = SnapshotRole(role);
            role.SetPermissions(request.Permissions!);
            var after = SnapshotRole(role);
            if (before == after) return Result.Success();
            await roles.UpdateAsync(role, token);
            await LogAsync("role.permissions", "role", id, request.Reason!, ip, before, after, token);
            return Result.Success();
        }, ct);
    }

    private Task<Result> UpdateStaffAsync(Guid id, string operation, string? reason, string? ip, Action<User> change, CancellationToken ct)
    {
        if (!ValidReason(reason))
            return Task.FromResult(Result.Failure("staff.invalid", "Nhập lý do thay đổi, tối đa 500 ký tự."));

        return transactions.ExecuteAsync(async token =>
        {
            var user = await users.GetByIdAsync(id, token);
            if (user is null) return Result.Failure("staff.not_found", "Không tìm thấy tài khoản.");
            if (IsSystemAccount(user) || user.Id == actor.UserId)
                return Result.Failure("staff.protected", "Tài khoản quản trị toàn hệ thống được bảo vệ.");

            var before = SnapshotUser(user);
            change(user);
            var after = SnapshotUser(user);
            if (before == after) return Result.Success();
            await users.UpdateAsync(user, token);
            await LogAsync(operation, "staff", id, reason!, ip, before, after, token);
            return Result.Success();
        }, ct);
    }

    private async Task<Result<IReadOnlyList<StaffAssignment>>> ValidateAssignmentsAsync(
        Guid defaultClinicId, IReadOnlyList<StaffAssignment>? assignments, CancellationToken ct)
    {
        if (defaultClinicId == Guid.Empty || assignments is not { Count: > 0 and <= 50 } ||
            assignments.Any(item => item is null || item.RoleId == Guid.Empty || item.ClinicId is null || item.ClinicId == Guid.Empty) ||
            !assignments.Any(item => item.ClinicId == defaultClinicId) || assignments.Distinct().Count() != assignments.Count)
            return Result<IReadOnlyList<StaffAssignment>>.Failure("staff.invalid", "Chọn vai trò theo chi nhánh và một chi nhánh mặc định trong danh sách.");

        var roleIds = assignments.Select(item => item.RoleId).Distinct().ToArray();
        var assignedRoles = await roles.GetByIdsAsync(roleIds, ct);
        if (assignedRoles.Count != roleIds.Length || assignedRoles.Any(role => role.Name.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)))
            return Result<IReadOnlyList<StaffAssignment>>.Failure("staff.invalid", "Chọn vai trò chi nhánh đang có trong danh mục.");

        var activeClinics = (await clinics.GetAllAsync(activeOnly: true, ct)).Select(clinic => clinic.Id).ToHashSet();
        if (assignments.Any(item => !activeClinics.Contains(item.ClinicId!.Value)))
            return Result<IReadOnlyList<StaffAssignment>>.Failure("staff.invalid", "Chọn chi nhánh đang hoạt động.");

        return Result<IReadOnlyList<StaffAssignment>>.Success(assignments);
    }

    private void SetAssignments(User user, Guid defaultClinicId, IReadOnlyList<StaffAssignment> desired)
    {
        foreach (var old in user.Assignments.ToArray())
            if (!desired.Contains(new(old.RoleId, old.ClinicId)))
                user.RevokeRole(old.RoleId, old.ClinicId);
        foreach (var assignment in desired)
            user.AssignRole(assignment.RoleId, assignment.ClinicId, actor.UserId, clock.UtcNow);
        if (user.DefaultClinicId != defaultClinicId)
            user.SetDefaultClinic(defaultClinicId);
    }

    private Task LogAsync(string operation, string entity, Guid entityId, string reason, string? ip,
        string? before, string? after, CancellationToken ct) =>
        audits.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, actor.UserId!.Value, ip, operation, entity, entityId,
            reason.Trim(), before, after), ct);

    private static bool IsSystemAccount(User user) => user.Assignments.Any(item => item.ClinicId is null);
    private static StaffView ToView(User user) => new(user.Id, user.Email, user.FullName, user.IsActive,
        user.LockoutEnd, user.DefaultClinicId, ToAssignments(user), IsSystemAccount(user), user.Phone, user.Address);
    private static StaffAssignment[] ToAssignments(User user) => user.Assignments.Select(item =>
        new StaffAssignment(item.RoleId, item.ClinicId)).OrderBy(item => item.ClinicId).ThenBy(item => item.RoleId).ToArray();
    private static string SnapshotUser(User user) =>
        JsonSerializer.Serialize(new { user.FullName, user.Phone, user.Address, user.IsActive, user.AccessFailedCount, user.LockoutEnd, user.DefaultClinicId, Assignments = ToAssignments(user) });
    private static string SnapshotRole(Role role) => JsonSerializer.Serialize(role.Permissions.Order(StringComparer.Ordinal));
    private static bool ValidReason(string? reason) => !string.IsNullOrWhiteSpace(reason) && reason.Length <= 500;
    private static bool ValidPermissions(IReadOnlyList<string>? permissions) =>
        permissions is not null && permissions.Count <= DefaultPermissions.All.Count &&
        permissions.All(permission => permission is not null && DefaultPermissions.All.Contains(permission));

    [GeneratedRegex("^[a-z][a-z0-9-]{1,59}$", RegexOptions.CultureInvariant)]
    private static partial Regex RoleNamePattern();
}
