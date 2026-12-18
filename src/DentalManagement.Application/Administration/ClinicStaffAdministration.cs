using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Identity;

namespace DentalManagement.Application.Administration;

public sealed record ClinicStaffView(
    Guid Id,
    string Email,
    string FullName,
    bool IsActive,
    DateTimeOffset? LockoutEnd,
    IReadOnlyList<Guid> RoleIds,
    bool IsDefaultClinic);

public sealed record ClinicStaffRole(Guid Id, string Name, string? Description);

public sealed record SetClinicStaffRoles(IReadOnlyList<Guid>? RoleIds, string? Reason);

public sealed record ClinicStaffReason(string? Reason);

public sealed class ClinicStaffAdministration(
    IUserRepository users,
    IRoleRepository roles,
    IAuditRepository audits,
    ICurrentUser actor,
    IClock clock,
    ITransactionRunner transactions)
{
    public async Task<PagedResult<ClinicStaffView>> ListAsync(
        Guid clinicId, PagedQuery page, string? search, Guid? roleId, bool? active, CancellationToken ct)
    {
        var result = await users.ListAsync(page, search, clinicId, roleId, active, ct);
        return new(
            result.Items.Where(user => !IsSystemAccount(user)).Select(user => ToView(user, clinicId)).ToArray(),
            result.Page, result.PageSize, result.TotalCount);
    }

    public async Task<IReadOnlyList<ClinicStaffRole>> RolesAsync(CancellationToken ct) =>
        (await roles.GetAllAsync(ct))
            .Where(role => !role.Name.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase))
            .OrderBy(role => role.Name)
            .Select(role => new ClinicStaffRole(role.Id, role.Name, role.Description))
            .ToArray();

    public Task<Result> SetRolesAsync(
        Guid clinicId, Guid userId, SetClinicStaffRoles request, string? ip, CancellationToken ct)
    {
        if (!ValidReason(request.Reason) || request.RoleIds is not { Count: > 0 and <= 50 })
            return Task.FromResult(Result.Failure("staff.invalid", "Chọn ít nhất một vai trò và nhập lý do thay đổi."));

        var roleIds = request.RoleIds.Distinct().ToArray();
        if (roleIds.Length != request.RoleIds.Count || roleIds.Any(id => id == Guid.Empty))
            return Task.FromResult(Result.Failure("staff.invalid", "Danh sách vai trò không hợp lệ."));

        return transactions.ExecuteAsync(async token =>
        {
            var user = await users.GetByIdAsync(userId, token);
            if (user is null || !user.Assignments.Any(item => item.ClinicId == clinicId))
                return Result.Failure("staff.not_found", "Không tìm thấy tài khoản trong chi nhánh này.");
            if (IsSystemAccount(user) || user.Id == actor.UserId)
                return Result.Failure("staff.protected", "Không thể thay đổi tài khoản hệ thống hoặc tài khoản của chính mình.");

            var assignedRoles = await roles.GetByIdsAsync(roleIds, token);
            if (assignedRoles.Count != roleIds.Length ||
                assignedRoles.Any(role => role.Name.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)))
                return Result.Failure("staff.invalid", "Chọn vai trò hợp lệ, không phải SuperAdmin.");

            var before = Snapshot(user);
            foreach (var assignment in user.Assignments.Where(item => item.ClinicId == clinicId).ToArray())
                if (!roleIds.Contains(assignment.RoleId))
                    user.RevokeRole(assignment.RoleId, clinicId);
            foreach (var roleId in roleIds)
                user.AssignRole(roleId, clinicId, actor.UserId, clock.UtcNow);

            var after = Snapshot(user);
            if (before == after) return Result.Success();
            await users.UpdateAsync(user, token);
            await LogAsync("staff.clinic_roles", user.Id, request.Reason!, ip, before, after, token);
            return Result.Success();
        }, ct);
    }

    public Task<Result> RemoveAsync(Guid clinicId, Guid userId, ClinicStaffReason request, string? ip, CancellationToken ct)
    {
        if (!ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("staff.invalid", "Nhập lý do gỡ tài khoản khỏi chi nhánh."));

        return transactions.ExecuteAsync(async token =>
        {
            var user = await users.GetByIdAsync(userId, token);
            if (user is null || !user.Assignments.Any(item => item.ClinicId == clinicId))
                return Result.Failure("staff.not_found", "Không tìm thấy tài khoản trong chi nhánh này.");
            if (IsSystemAccount(user) || user.Id == actor.UserId)
                return Result.Failure("staff.protected", "Không thể thay đổi tài khoản hệ thống hoặc tài khoản của chính mình.");

            var remaining = user.Assignments.Where(item => item.ClinicId != clinicId).ToArray();
            if (remaining.Length == 0)
                return Result.Failure("staff.last_clinic", "Tài khoản chỉ thuộc chi nhánh này. Hãy vô hiệu hóa tài khoản thay vì gỡ.");

            var before = Snapshot(user);
            var newDefault = user.DefaultClinicId == clinicId
                ? remaining.OrderBy(item => item.ClinicId).First().ClinicId!.Value
                : user.DefaultClinicId;
            foreach (var assignment in user.Assignments.Where(item => item.ClinicId == clinicId).ToArray())
                user.RevokeRole(assignment.RoleId, clinicId);
            if (newDefault is { } defaultClinic && user.DefaultClinicId != defaultClinic)
                user.SetDefaultClinic(defaultClinic);

            var after = Snapshot(user);
            await users.UpdateAsync(user, token);
            await LogAsync("staff.clinic_remove", user.Id, request.Reason!, ip, before, after, token);
            return Result.Success();
        }, ct);
    }

    private Task LogAsync(string operation, Guid entityId, string reason, string? ip,
        string? before, string? after, CancellationToken ct) =>
        audits.AppendAsync(new AuditEntry(Guid.NewGuid(), clock.UtcNow, actor.UserId!.Value, ip, operation,
            "staff", entityId, reason.Trim(), before, after), ct);

    private static bool ValidReason(string? reason) =>
        !string.IsNullOrWhiteSpace(reason) && reason.Trim().Length <= 500;

    private static bool IsSystemAccount(User user) => user.Assignments.Any(item => item.ClinicId is null);

    private static ClinicStaffView ToView(User user, Guid clinicId) => new(
        user.Id,
        user.Email,
        user.FullName,
        user.IsActive,
        user.LockoutEnd,
        user.Assignments.Where(item => item.ClinicId == clinicId).Select(item => item.RoleId).Distinct().OrderBy(id => id).ToArray(),
        user.DefaultClinicId == clinicId);

    private static string Snapshot(User user) => JsonSerializer.Serialize(new
    {
        user.DefaultClinicId,
        Assignments = user.Assignments
            .Select(item => new { item.RoleId, item.ClinicId })
            .OrderBy(item => item.ClinicId)
            .ThenBy(item => item.RoleId)
            .ToArray()
    });
}
