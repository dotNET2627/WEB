using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Identity;
using DentalManagement.Domain.Payroll;

namespace DentalManagement.Application.Administration;

public sealed record PayrollStaffRow(
    Guid UserId,
    string FullName,
    string Email,
    bool IsActive,
    bool IsSystemAccount,
    IReadOnlyList<StaffAssignment> Assignments,
    decimal? BaseSalary,
    decimal TotalBonus);

public sealed record PayrollBonusRow(
    Guid Id,
    Guid UserId,
    string FullName,
    string Email,
    decimal Amount,
    string Reason,
    DateTimeOffset AwardedAt,
    DateTimeOffset CreatedAt);

public sealed record SetStaffSalary(decimal? BaseSalary, string? Reason);

public sealed record UpsertStaffBonus(Guid UserId, decimal? Amount, string? Reason, DateTimeOffset? AwardedAt);

public sealed record UpdateStaffBonus(decimal? Amount, string? Reason, DateTimeOffset? AwardedAt);

public sealed record PayrollDeleteReason(string? Reason);

public sealed class PayrollAdministration(
    IUserRepository users,
    IStaffSalaryRepository salaries,
    IStaffBonusRepository bonuses,
    IAuditRepository audits,
    ICurrentUser actor,
    IClock clock,
    ITransactionRunner transactions)
{
    private const decimal MaxMoney = 1_000_000_000_000m;

    public async Task<PagedResult<PayrollStaffRow>> ListSalariesAsync(PagedQuery page, string? search, CancellationToken ct)
    {
        var result = await users.ListAsync(page, search, null, null, null, ct);
        var ids = result.Items.Select(user => user.Id).ToArray();
        var salaryByUser = (await salaries.GetByUserIdsAsync(ids, ct)).ToDictionary(item => item.UserId);
        var bonusByUser = (await bonuses.ListByUserIdsAsync(ids, ct))
            .GroupBy(item => item.UserId)
            .ToDictionary(group => group.Key, group => group.Sum(item => item.Amount));

        var rows = result.Items.Select(user => new PayrollStaffRow(
            user.Id,
            user.FullName,
            user.Email,
            user.IsActive,
            IsSystemAccount(user),
            ToAssignments(user),
            salaryByUser.TryGetValue(user.Id, out var salary) ? salary.BaseSalary : null,
            bonusByUser.GetValueOrDefault(user.Id))).ToArray();
        return new(rows, result.Page, result.PageSize, result.TotalCount);
    }

    public Task<Result> SetSalaryAsync(Guid userId, SetStaffSalary request, string? ip, CancellationToken ct)
    {
        if (request.BaseSalary is not { } baseSalary || baseSalary < 0 || baseSalary > MaxMoney || !ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid", "Lương cơ bản phải từ 0 đến 1.000.000.000.000 và cần lý do tối đa 500 ký tự."));

        return transactions.ExecuteAsync(async token =>
        {
            var user = await users.GetByIdAsync(userId, token);
            if (user is null) return Result.Failure("payroll.not_found", "Không tìm thấy nhân sự.");

            var before = (await salaries.GetByUserIdsAsync([userId], token)).FirstOrDefault();
            var now = clock.UtcNow;
            await salaries.UpsertAsync(new StaffSalary(userId, baseSalary, now, actor.UserId), token);
            await LogAsync("payroll.salary_update", "staff", userId, request.Reason!, ip,
                before is null ? null : Snapshot(before), Snapshot(new StaffSalary(userId, baseSalary, now, actor.UserId)), token);
            return Result.Success();
        }, ct);
    }

    public async Task<PagedResult<PayrollBonusRow>> ListBonusesAsync(PagedQuery page, string? search, CancellationToken ct)
    {
        // ponytail: lọc/phân trang trong app; đẩy filter xuống Mongo khi số khoản thưởng lớn
        var all = await bonuses.ListAllAsync(ct);
        var userIds = all.Select(item => item.UserId).Distinct().ToArray();
        var usersById = (await users.GetByIdsAsync(userIds, ct)).ToDictionary(user => user.Id);
        var term = search?.Trim();
        var matched = all
            .Select(bonus =>
            {
                usersById.TryGetValue(bonus.UserId, out var user);
                return new PayrollBonusRow(bonus.Id, bonus.UserId, user?.FullName ?? "", user?.Email ?? "",
                    bonus.Amount, bonus.Reason, bonus.AwardedAt, bonus.CreatedAt);
            })
            .Where(row => string.IsNullOrEmpty(term) ||
                row.FullName.Contains(term, StringComparison.OrdinalIgnoreCase) ||
                row.Email.Contains(term, StringComparison.OrdinalIgnoreCase) ||
                row.Reason.Contains(term, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(row => row.AwardedAt)
            .ThenBy(row => row.Id)
            .ToArray();
        var items = matched.Skip((page.Page - 1) * page.PageSize).Take(page.PageSize).ToArray();
        return new(items, page.Page, page.PageSize, matched.LongLength);
    }

    public async Task<Result<Guid>> CreateBonusAsync(UpsertStaffBonus request, string? ip, CancellationToken ct)
    {
        if (request.Amount is not { } amount || amount <= 0 || amount > MaxMoney ||
            !ValidReason(request.Reason) || !ValidAwardedAt(request.AwardedAt))
            return Result<Guid>.Failure("payroll.invalid", "Số tiền phải lớn hơn 0, lý do bắt buộc và ngày thưởng không quá 1 ngày trong tương lai.");

        var user = await users.GetByIdAsync(request.UserId, ct);
        if (user is null) return Result<Guid>.Failure("payroll.not_found", "Không tìm thấy nhân sự.");

        var now = clock.UtcNow;
        var bonus = new StaffBonus(Guid.NewGuid(), request.UserId, amount, request.Reason!.Trim(),
            request.AwardedAt!.Value, now, now, actor.UserId);
        await transactions.ExecuteAsync(async token =>
        {
            await bonuses.AddAsync(bonus, token);
            await LogAsync("payroll.bonus_create", "bonus", bonus.Id, bonus.Reason, ip, null, Snapshot(bonus), token);
        }, ct);
        return Result<Guid>.Success(bonus.Id);
    }

    public Task<Result> UpdateBonusAsync(Guid id, UpdateStaffBonus request, string? ip, CancellationToken ct)
    {
        if (request.Amount is not { } amount || amount <= 0 || amount > MaxMoney ||
            !ValidReason(request.Reason) || !ValidAwardedAt(request.AwardedAt))
            return Task.FromResult(Result.Failure("payroll.invalid", "Số tiền phải lớn hơn 0, lý do bắt buộc và ngày thưởng không quá 1 ngày trong tương lai."));

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await bonuses.GetByIdAsync(id, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy khoản thưởng.");

            var before = Snapshot(existing);
            var updated = existing with
            {
                Amount = amount,
                Reason = request.Reason!.Trim(),
                AwardedAt = request.AwardedAt!.Value,
                UpdatedAt = clock.UtcNow
            };
            await bonuses.UpdateAsync(updated, token);
            await LogAsync("payroll.bonus_update", "bonus", id, updated.Reason, ip, before, Snapshot(updated), token);
            return Result.Success();
        }, ct);
    }

    public Task<Result> DeleteBonusAsync(Guid id, PayrollDeleteReason request, string? ip, CancellationToken ct)
    {
        if (!ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid", "Nhập lý do xóa, tối đa 500 ký tự."));

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await bonuses.GetByIdAsync(id, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy khoản thưởng.");

            await bonuses.DeleteAsync(id, token);
            await LogAsync("payroll.bonus_delete", "bonus", id, request.Reason!, ip, Snapshot(existing), null, token);
            return Result.Success();
        }, ct);
    }

    private bool ValidAwardedAt(DateTimeOffset? awardedAt) =>
        awardedAt is { } value && value <= clock.UtcNow.AddDays(1);

    private Task LogAsync(string operation, string entity, Guid entityId, string reason, string? ip,
        string? before, string? after, CancellationToken ct) =>
        audits.AppendAsync(new AuditEntry(Guid.NewGuid(), clock.UtcNow, actor.UserId!.Value, ip, operation, entity,
            entityId, reason.Trim(), before, after), ct);

    private static StaffAssignment[] ToAssignments(User user) => user.Assignments
        .Select(item => new StaffAssignment(item.RoleId, item.ClinicId))
        .OrderBy(item => item.ClinicId).ThenBy(item => item.RoleId).ToArray();
    private static bool IsSystemAccount(User user) => user.Assignments.Any(item => item.ClinicId is null);
    private static string Snapshot(StaffSalary salary) => JsonSerializer.Serialize(new { salary.UserId, salary.BaseSalary });
    private static string Snapshot(StaffBonus bonus) => JsonSerializer.Serialize(new
    {
        bonus.Id,
        bonus.UserId,
        bonus.Amount,
        bonus.Reason,
        bonus.AwardedAt,
        bonus.CreatedAt,
        bonus.CreatedBy
    });
    private static bool ValidReason(string? reason) =>
        !string.IsNullOrWhiteSpace(reason) && reason.Trim().Length <= 500;
}
