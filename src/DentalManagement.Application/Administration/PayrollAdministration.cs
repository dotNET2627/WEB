using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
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
    DateOnly? SalaryEffectiveFrom,
    decimal TotalBonus);

public sealed record StaffSalaryHistoryEntry(
    Guid Id,
    decimal BaseSalary,
    DateOnly EffectiveFrom,
    DateOnly? EffectiveTo,
    string? Note,
    DateTimeOffset CreatedAt);

public sealed record SetStaffSalary(decimal? BaseSalary, DateOnly? EffectiveFrom, string? Note, string? Reason);

public sealed record PayrollBonusRow(
    Guid Id,
    Guid UserId,
    string FullName,
    string Email,
    string Period,
    decimal Amount,
    string Category,
    string Reason,
    DateOnly AwardedAt,
    string Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ApprovedAt,
    DateTimeOffset? PaidAt,
    string? VoidReason);

public sealed record UpsertStaffBonus(
    Guid UserId,
    decimal? Amount,
    string? Category,
    string? Reason,
    string? Period,
    DateOnly? AwardedAt,
    string? ReasonAudit = null);

public sealed record UpdateStaffBonus(
    decimal? Amount,
    string? Category,
    string? Reason,
    string? Period,
    DateOnly? AwardedAt);

public sealed record PayrollActionReason(string? Reason);

public sealed record GeneratePayrollPeriod(string? Period, string? Reason);

public sealed record PayrollItemBonusView(
    Guid BonusId,
    decimal Amount,
    string Category,
    string Reason,
    DateOnly AwardedAt);

public sealed record PayrollItemView(
    Guid Id,
    Guid UserId,
    string FullName,
    string Email,
    decimal BaseSalary,
    decimal TotalBonus,
    decimal NetPay,
    IReadOnlyList<PayrollItemBonusView> Bonuses,
    DateTimeOffset ComputedAt);

public sealed record PayrollPeriodView(
    string Period,
    string Status,
    decimal TotalSalary,
    decimal TotalBonus,
    decimal TotalNetPay,
    int ItemCount,
    DateTimeOffset? GeneratedAt,
    DateTimeOffset? LockedAt,
    DateTimeOffset? PaidAt,
    IReadOnlyList<PayrollItemView> Items);

public sealed record PayrollPeriodGeneration(PayrollPeriodView View, bool Created);

public sealed class PayrollAdministration(
    IUserRepository users,
    IStaffSalaryRepository salaries,
    IStaffBonusRepository bonuses,
    IPayrollPeriodRepository periods,
    IAuditRepository audits,
    ICurrentUser actor,
    IClock clock,
    ITransactionRunner transactions)
{
    private const decimal MaxMoney = 1_000_000_000_000m;
    private const string DraftPeriod = "draft";
    private const string LockedPeriod = "locked";
    private const string PaidPeriod = "paid";
    private const string LockedMessage = "Kỳ lương đã khóa hoặc đã chi nên không thể thay đổi.";

    public async Task<PagedResult<PayrollStaffRow>> ListSalariesAsync(
        PagedQuery page, string? search, string? period, CancellationToken ct)
    {
        var targetPeriod = string.IsNullOrWhiteSpace(period) ? CurrentPeriod() : period.Trim();
        var result = await users.ListAsync(page, search, null, null, null, ct);
        var ids = result.Items.Select(user => user.Id).ToArray();
        var asOf = Today();
        var salaryByUser = (await salaries.GetCurrentByUserIdsAsync(ids, asOf, ct)).ToDictionary(item => item.UserId);
        var bonusByUser = (await bonuses.ListByPeriodAsync(targetPeriod, ct))
            .Where(item => item.Status is BonusStatusToken.Approved or BonusStatusToken.Paid)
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
            salary?.EffectiveFrom,
            bonusByUser.GetValueOrDefault(user.Id))).ToArray();
        return new(rows, result.Page, result.PageSize, result.TotalCount);
    }

    public Task<Result> SetSalaryAsync(Guid userId, SetStaffSalary request, string? ip, CancellationToken ct)
    {
        if (request.BaseSalary is not { } baseSalary || baseSalary < 0 || baseSalary > MaxMoney ||
            request.EffectiveFrom is not { } effectiveFrom ||
            !ValidNote(request.Note) || !ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid",
                "Kiểm tra lương cơ bản (0 đến 1.000.000.000.000), ngày hiệu lực, ghi chú và lý do tối đa 500 ký tự."));

        var note = NormalizeNote(request.Note);
        var reason = request.Reason!.Trim();
        return transactions.ExecuteAsync(async token =>
        {
            var user = await users.GetByIdAsync(userId, token);
            if (user is null) return Result.Failure("payroll.not_found", "Không tìm thấy nhân sự.");

            var history = await salaries.GetHistoryAsync(userId, token);
            var latest = history.OrderByDescending(item => item.EffectiveFrom).FirstOrDefault();
            if (latest is not null && effectiveFrom < latest.EffectiveFrom)
                return Result.Failure("payroll.invalid",
                    "Ngày hiệu lực không được trước mốc lương mới nhất của nhân sự.");

            var now = clock.UtcNow;
            if (latest is not null && effectiveFrom == latest.EffectiveFrom)
            {
                var before = Snapshot(latest);
                var updated = latest with
                {
                    BaseSalary = baseSalary,
                    Note = note,
                    UpdatedAt = now,
                    UpdatedBy = actor.UserId
                };
                await salaries.UpdateAsync(updated, token);
                await LogAsync("payroll.salary_update", "staff", userId, reason, ip, before, Snapshot(updated), token);
                return Result.Success();
            }

            string? beforeAppend = null;
            if (latest is not null)
            {
                beforeAppend = Snapshot(latest);
                var closed = latest with
                {
                    EffectiveTo = effectiveFrom.AddDays(-1),
                    UpdatedAt = now,
                    UpdatedBy = actor.UserId
                };
                await salaries.UpdateAsync(closed, token);
            }

            var created = new StaffSalaryRecord(Guid.NewGuid(), userId, baseSalary, effectiveFrom, null, note,
                now, actor.UserId, now, actor.UserId);
            await salaries.AddAsync(created, token);
            await LogAsync("payroll.salary_update", "staff", userId, reason, ip, beforeAppend, Snapshot(created), token);
            return Result.Success();
        }, ct);
    }

    public async Task<Result<IReadOnlyList<StaffSalaryHistoryEntry>>> SalaryHistoryAsync(Guid userId, CancellationToken ct)
    {
        if (await users.GetByIdAsync(userId, ct) is null)
            return Result<IReadOnlyList<StaffSalaryHistoryEntry>>.Failure("payroll.not_found", "Không tìm thấy nhân sự.");

        var history = await salaries.GetHistoryAsync(userId, ct);
        IReadOnlyList<StaffSalaryHistoryEntry> entries = history
            .OrderByDescending(item => item.EffectiveFrom)
            .Select(item => new StaffSalaryHistoryEntry(
                item.Id, item.BaseSalary, item.EffectiveFrom, item.EffectiveTo, item.Note, item.CreatedAt))
            .ToArray();
        return Result<IReadOnlyList<StaffSalaryHistoryEntry>>.Success(entries);
    }

    public async Task<PagedResult<PayrollBonusRow>> ListBonusesAsync(
        PagedQuery page, string? search, string? period, string? status, string? category, CancellationToken ct)
    {
        // ponytail: lọc/phân trang trong app; đẩy filter xuống Mongo khi số khoản thưởng lớn
        var all = await bonuses.ListAllAsync(ct);
        var userIds = all.Select(item => item.UserId).Distinct().ToArray();
        var usersById = (await users.GetByIdsAsync(userIds, ct)).ToDictionary(user => user.Id);
        var term = search?.Trim();
        var targetPeriod = string.IsNullOrWhiteSpace(period) ? null : period.Trim();
        var targetStatus = string.IsNullOrWhiteSpace(status) ? null : status.Trim();
        var targetCategory = string.IsNullOrWhiteSpace(category) ? null : category.Trim();

        var matched = all
            .Where(bonus => targetPeriod is null || bonus.Period == targetPeriod)
            .Where(bonus => targetStatus is null || bonus.Status == targetStatus)
            .Where(bonus => targetCategory is null || bonus.Category == targetCategory)
            .Select(bonus =>
            {
                usersById.TryGetValue(bonus.UserId, out var user);
                return new PayrollBonusRow(
                    bonus.Id, bonus.UserId, user?.FullName ?? "", user?.Email ?? "",
                    bonus.Period, bonus.Amount, bonus.Category, bonus.Reason, bonus.AwardedAt, bonus.Status,
                    bonus.CreatedAt, bonus.ApprovedAt, bonus.PaidAt, bonus.VoidReason);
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

    public Task<Result<Guid>> CreateBonusAsync(UpsertStaffBonus request, string? ip, CancellationToken ct)
    {
        if (request.UserId == Guid.Empty || !TryValidateBonus(request.Amount, request.Category, request.Reason,
                request.Period, request.AwardedAt, out var amount, out var category, out var reason,
                out var period, out var awardedAt))
            return Task.FromResult(Result<Guid>.Failure("payroll.invalid", BonusInvalidMessage));
        var auditReason = string.IsNullOrWhiteSpace(request.ReasonAudit) ? reason : request.ReasonAudit.Trim();
        if (auditReason.Length > 500)
            return Task.FromResult(Result<Guid>.Failure("payroll.invalid", BonusInvalidMessage));

        return transactions.ExecuteAsync(async token =>
        {
            if (await users.GetByIdAsync(request.UserId, token) is null)
                return Result<Guid>.Failure("payroll.not_found", "Không tìm thấy nhân sự.");
            if (await PeriodLockedAsync(period, token))
                return Result<Guid>.Failure("payroll.period_locked", LockedMessage);

            var now = clock.UtcNow;
            var bonus = new StaffBonus(Guid.NewGuid(), request.UserId, period, amount, category, reason, awardedAt,
                BonusStatusToken.Pending, now, actor.UserId, now, null, null, null, null, null, null, null);
            await bonuses.AddAsync(bonus, token);
            await LogAsync("payroll.bonus_create", "bonus", bonus.Id, auditReason, ip, null, Snapshot(bonus), token);
            return Result<Guid>.Success(bonus.Id);
        }, ct);
    }

    public Task<Result> UpdateBonusAsync(Guid id, UpdateStaffBonus request, string? ip, CancellationToken ct)
    {
        if (!TryValidateBonus(request.Amount, request.Category, request.Reason, request.Period, request.AwardedAt,
                out var amount, out var category, out var reason, out var period, out var awardedAt))
            return Task.FromResult(Result.Failure("payroll.invalid", BonusInvalidMessage));

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await bonuses.GetByIdAsync(id, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy khoản thưởng.");
            if (existing.Status is not (BonusStatusToken.Pending or BonusStatusToken.Approved))
                return Result.Failure("payroll.invalid", "Chỉ sửa được khoản thưởng chờ duyệt hoặc đã duyệt.");
            if (await PeriodLockedAsync(existing.Period, token) || await PeriodLockedAsync(period, token))
                return Result.Failure("payroll.period_locked", LockedMessage);

            var updated = existing with
            {
                Amount = amount,
                Category = category,
                Reason = reason,
                Period = period,
                AwardedAt = awardedAt,
                UpdatedAt = clock.UtcNow
            };
            await bonuses.UpdateAsync(updated, token);
            await LogAsync("payroll.bonus_update", "bonus", id, reason, ip, Snapshot(existing), Snapshot(updated), token);
            return Result.Success();
        }, ct);
    }

    public Task<Result> ApproveBonusAsync(Guid id, PayrollActionReason request, string? ip, CancellationToken ct)
    {
        if (!ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid", ReasonMessage));
        var reason = request.Reason!.Trim();

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await bonuses.GetByIdAsync(id, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy khoản thưởng.");
            if (existing.Status != BonusStatusToken.Pending)
                return Result.Failure("payroll.invalid", "Chỉ duyệt được khoản thưởng đang chờ duyệt.");
            if (await PeriodLockedAsync(existing.Period, token))
                return Result.Failure("payroll.period_locked", LockedMessage);

            var now = clock.UtcNow;
            var updated = existing with
            {
                Status = BonusStatusToken.Approved,
                ApprovedAt = now,
                ApprovedBy = actor.UserId,
                UpdatedAt = now
            };
            await bonuses.UpdateAsync(updated, token);
            await LogAsync("payroll.bonus_approve", "bonus", id, reason, ip, Snapshot(existing), Snapshot(updated), token);
            return Result.Success();
        }, ct);
    }

    public Task<Result> PayBonusAsync(Guid id, PayrollActionReason request, string? ip, CancellationToken ct)
    {
        if (!ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid", ReasonMessage));
        var reason = request.Reason!.Trim();

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await bonuses.GetByIdAsync(id, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy khoản thưởng.");
            if (existing.Status != BonusStatusToken.Approved)
                return Result.Failure("payroll.invalid", "Chỉ chi được khoản thưởng đã duyệt.");
            if (await PeriodLockedAsync(existing.Period, token))
                return Result.Failure("payroll.period_locked", LockedMessage);

            var now = clock.UtcNow;
            var updated = existing with
            {
                Status = BonusStatusToken.Paid,
                PaidAt = now,
                PaidBy = actor.UserId,
                UpdatedAt = now
            };
            await bonuses.UpdateAsync(updated, token);
            await LogAsync("payroll.bonus_pay", "bonus", id, reason, ip, Snapshot(existing), Snapshot(updated), token);
            return Result.Success();
        }, ct);
    }

    public Task<Result> VoidBonusAsync(Guid id, PayrollActionReason request, string? ip, CancellationToken ct)
    {
        if (!ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid", "Nhập lý do hủy khoản thưởng, tối đa 500 ký tự."));
        var reason = request.Reason!.Trim();

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await bonuses.GetByIdAsync(id, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy khoản thưởng.");
            if (existing.Status == BonusStatusToken.Void)
                return Result.Failure("payroll.invalid", "Khoản thưởng đã được hủy trước đó.");
            if (await PeriodLockedAsync(existing.Period, token))
                return Result.Failure("payroll.period_locked", LockedMessage);

            var now = clock.UtcNow;
            var updated = existing with
            {
                Status = BonusStatusToken.Void,
                VoidReason = reason,
                VoidedAt = now,
                VoidedBy = actor.UserId,
                UpdatedAt = now
            };
            await bonuses.UpdateAsync(updated, token);
            await LogAsync("payroll.bonus_void", "bonus", id, reason, ip, Snapshot(existing), Snapshot(updated), token);
            return Result.Success();
        }, ct);
    }

    public async Task<PagedResult<PayrollPeriodView>> ListPeriodsAsync(PagedQuery page, CancellationToken ct)
    {
        var all = await periods.ListAllAsync(ct);
        var items = all
            .Skip((page.Page - 1) * page.PageSize)
            .Take(page.PageSize)
            .Select(item => ToView(item, []))
            .ToArray();
        return new(items, page.Page, page.PageSize, all.Count);
    }

    public async Task<Result<PayrollPeriodView>> GetPeriodAsync(string period, CancellationToken ct)
    {
        if (!TryParsePeriod(period, out _))
            return Result<PayrollPeriodView>.Failure("payroll.invalid", "Kỳ lương phải có dạng YYYY-MM.");
        var entity = await periods.GetAsync(period, ct);
        if (entity is null)
            return Result<PayrollPeriodView>.Failure("payroll.not_found", "Không tìm thấy kỳ lương.");
        var items = await periods.GetItemsAsync(period, ct);
        return Result<PayrollPeriodView>.Success(ToView(entity, items.Select(ToItemView).ToArray()));
    }

    public Task<Result<PayrollPeriodGeneration>> GeneratePeriodAsync(
        GeneratePayrollPeriod request, string? ip, CancellationToken ct)
    {
        if (!TryParsePeriod(request.Period, out var lastDay) || !ValidReason(request.Reason))
            return Task.FromResult(Result<PayrollPeriodGeneration>.Failure("payroll.invalid",
                "Kỳ lương phải có dạng YYYY-MM và cần lý do tối đa 500 ký tự."));
        var period = request.Period!;
        var reason = request.Reason!.Trim();

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await periods.GetAsync(period, token);
            if (existing is not null && existing.Status is LockedPeriod or PaidPeriod)
                return Result<PayrollPeriodGeneration>.Failure("payroll.period_locked", LockedMessage);

            var allUsers = await ListAllUsersAsync(token);
            var included = allUsers.Where(user => !IsSystemAccount(user)).ToArray();
            var userIds = included.Select(user => user.Id).ToArray();
            var salaryByUser = (await salaries.GetCurrentByUserIdsAsync(userIds, lastDay, token))
                .ToDictionary(item => item.UserId);
            var bonusesByUser = (await bonuses.ListByPeriodAsync(period, token))
                .Where(item => item.Status is BonusStatusToken.Approved or BonusStatusToken.Paid)
                .GroupBy(item => item.UserId)
                .ToDictionary(
                    group => group.Key,
                    group => group.OrderBy(item => item.AwardedAt).ThenBy(item => item.Id).ToArray());

            var now = clock.UtcNow;
            var items = included.Select(user =>
            {
                var baseSalary = salaryByUser.TryGetValue(user.Id, out var salary) ? salary.BaseSalary : 0m;
                var userBonuses = bonusesByUser.TryGetValue(user.Id, out var found) ? found : [];
                var bonusLines = userBonuses
                    .Select(item => new PayrollItemBonus(item.Id, item.Amount, item.Category, item.Reason, item.AwardedAt))
                    .ToArray();
                var totalBonus = bonusLines.Sum(item => item.Amount);
                return new PayrollItem(Guid.NewGuid(), period, user.Id, user.FullName, user.Email, baseSalary,
                    totalBonus, baseSalary + totalBonus, bonusLines, now);
            }).ToArray();

            var saved = new PayrollPeriod(
                period,
                DraftPeriod,
                items.Sum(item => item.BaseSalary),
                items.Sum(item => item.TotalBonus),
                items.Sum(item => item.NetPay),
                items.Length,
                now,
                actor.UserId,
                null,
                null,
                null,
                null,
                existing?.CreatedAt ?? now,
                now);
            await periods.UpsertAsync(saved, token);
            await periods.ReplaceItemsAsync(period, items, token);

            var view = ToView(saved, items.Select(ToItemView).ToArray());
            await LogAsync("payroll.period_generate", "payroll_period", PeriodEntityId(period), reason, ip,
                existing is null ? null : Snapshot(existing), Snapshot(saved), token);
            return Result<PayrollPeriodGeneration>.Success(new PayrollPeriodGeneration(view, existing is null));
        }, ct);
    }

    public Task<Result> LockPeriodAsync(string period, PayrollActionReason request, string? ip, CancellationToken ct)
    {
        if (!TryParsePeriod(period, out _) || !ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid",
                "Kỳ lương phải có dạng YYYY-MM và cần lý do tối đa 500 ký tự."));
        var reason = request.Reason!.Trim();

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await periods.GetAsync(period, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy kỳ lương.");
            if (existing.Status != DraftPeriod)
                return Result.Failure("payroll.invalid", "Chỉ khóa được kỳ lương đang ở trạng thái nháp.");

            var now = clock.UtcNow;
            var updated = existing with { Status = LockedPeriod, LockedAt = now, LockedBy = actor.UserId, UpdatedAt = now };
            await periods.UpsertAsync(updated, token);
            await LogAsync("payroll.period_lock", "payroll_period", PeriodEntityId(period), reason, ip,
                Snapshot(existing), Snapshot(updated), token);
            return Result.Success();
        }, ct);
    }

    public Task<Result> PayPeriodAsync(string period, PayrollActionReason request, string? ip, CancellationToken ct)
    {
        if (!TryParsePeriod(period, out _) || !ValidReason(request.Reason))
            return Task.FromResult(Result.Failure("payroll.invalid",
                "Kỳ lương phải có dạng YYYY-MM và cần lý do tối đa 500 ký tự."));
        var reason = request.Reason!.Trim();

        return transactions.ExecuteAsync(async token =>
        {
            var existing = await periods.GetAsync(period, token);
            if (existing is null) return Result.Failure("payroll.not_found", "Không tìm thấy kỳ lương.");
            if (existing.Status != LockedPeriod)
                return Result.Failure("payroll.invalid", "Chỉ đánh dấu đã chi được kỳ lương đã khóa.");

            var now = clock.UtcNow;
            var updated = existing with { Status = PaidPeriod, PaidAt = now, PaidBy = actor.UserId, UpdatedAt = now };
            await periods.UpsertAsync(updated, token);
            await LogAsync("payroll.period_pay", "payroll_period", PeriodEntityId(period), reason, ip,
                Snapshot(existing), Snapshot(updated), token);
            return Result.Success();
        }, ct);
    }

    private bool TryValidateBonus(
        decimal? rawAmount, string? rawCategory, string? rawReason, string? rawPeriod, DateOnly? rawAwardedAt,
        out decimal amount, out string category, out string reason, out string period, out DateOnly awardedAt)
    {
        amount = rawAmount ?? 0m;
        category = rawCategory?.Trim() ?? "";
        reason = rawReason?.Trim() ?? "";
        period = rawPeriod?.Trim() ?? "";
        awardedAt = rawAwardedAt ?? default;
        return rawAmount is { } value && value > 0 && value <= MaxMoney &&
            BonusCategoryToken.IsValid(category) &&
            reason.Length is > 0 and <= 500 &&
            TryParsePeriod(period, out _) &&
            rawAwardedAt is { } date && date <= Today().AddDays(1);
    }

    private async Task<bool> PeriodLockedAsync(string period, CancellationToken ct) =>
        await periods.GetAsync(period, ct) is { Status: LockedPeriod or PaidPeriod };

    private async Task<List<User>> ListAllUsersAsync(CancellationToken ct)
    {
        var all = new List<User>();
        for (var pageNumber = 1; pageNumber <= 10_000; pageNumber++)
        {
            var chunk = await users.ListAsync(new PagedQuery(pageNumber, 100), null, null, null, null, ct);
            all.AddRange(chunk.Items);
            if (chunk.Items.Count < 100 || all.Count >= chunk.TotalCount) break;
        }
        return all;
    }

    private Task LogAsync(string operation, string entity, Guid entityId, string reason, string? ip,
        string? before, string? after, CancellationToken ct) =>
        audits.AppendAsync(new AuditEntry(Guid.NewGuid(), clock.UtcNow, actor.UserId!.Value, ip, operation, entity,
            entityId, reason, before, after), ct);

    private DateOnly Today() =>
        DateOnly.FromDateTime(clock.UtcNow.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);

    private string CurrentPeriod()
    {
        var now = clock.UtcNow.ToOffset(AppointmentSchedule.ClinicOffset);
        return $"{now.Year:D4}-{now.Month:D2}";
    }

    private static bool TryParsePeriod(string? period, out DateOnly lastDay)
    {
        lastDay = default;
        if (!PeriodFormat.IsMatch(period) ||
            !DateOnly.TryParseExact(period + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None,
                out var firstDay))
            return false;
        lastDay = new DateOnly(firstDay.Year, firstDay.Month, DateTime.DaysInMonth(firstDay.Year, firstDay.Month));
        return true;
    }

    private static bool ValidReason(string? reason) =>
        !string.IsNullOrWhiteSpace(reason) && reason.Trim().Length <= 500;

    private static bool ValidNote(string? note) => note is null || note.Trim().Length <= 500;

    private static string? NormalizeNote(string? note) =>
        string.IsNullOrWhiteSpace(note) ? null : note.Trim();

    private static StaffAssignment[] ToAssignments(User user) => user.Assignments
        .Select(item => new StaffAssignment(item.RoleId, item.ClinicId))
        .OrderBy(item => item.ClinicId).ThenBy(item => item.RoleId).ToArray();

    private static bool IsSystemAccount(User user) => user.Assignments.Any(item => item.ClinicId is null);

    private static PayrollPeriodView ToView(PayrollPeriod period, IReadOnlyList<PayrollItemView> items) =>
        new(period.Period, period.Status, period.TotalSalary, period.TotalBonus, period.TotalNetPay, period.ItemCount,
            period.GeneratedAt, period.LockedAt, period.PaidAt, items);

    private static PayrollItemView ToItemView(PayrollItem item) =>
        new(item.Id, item.UserId, item.FullName, item.Email, item.BaseSalary, item.TotalBonus, item.NetPay,
            item.Bonuses.Select(bonus => new PayrollItemBonusView(
                bonus.BonusId, bonus.Amount, bonus.Category, bonus.Reason, bonus.AwardedAt)).ToArray(),
            item.ComputedAt);

    private static Guid PeriodEntityId(string period) =>
        new(SHA256.HashData(Encoding.UTF8.GetBytes($"payroll_period:{period}"))[..16]);

    private static string Snapshot(StaffSalaryRecord salary) => JsonSerializer.Serialize(new
    {
        salary.UserId,
        salary.BaseSalary,
        salary.EffectiveFrom,
        salary.EffectiveTo,
        salary.Note
    });

    private static string Snapshot(StaffBonus bonus) => JsonSerializer.Serialize(new
    {
        bonus.Id,
        bonus.UserId,
        bonus.Period,
        bonus.Amount,
        bonus.Category,
        bonus.Reason,
        bonus.AwardedAt,
        bonus.Status,
        bonus.CreatedAt,
        bonus.CreatedBy,
        bonus.ApprovedAt,
        bonus.PaidAt,
        bonus.VoidReason,
        bonus.VoidedAt
    });

    private static string Snapshot(PayrollPeriod period) => JsonSerializer.Serialize(new
    {
        period.Period,
        period.Status,
        period.TotalSalary,
        period.TotalBonus,
        period.TotalNetPay,
        period.ItemCount,
        period.GeneratedAt,
        period.LockedAt,
        period.PaidAt
    });

    private const string BonusInvalidMessage =
        "Số tiền phải lớn hơn 0, loại/kỳ hợp lệ, lý do bắt buộc tối đa 500 ký tự và ngày thưởng không quá 1 ngày trong tương lai.";
    private const string ReasonMessage = "Nhập lý do thao tác, tối đa 500 ký tự.";
}
