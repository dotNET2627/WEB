using System.Text.RegularExpressions;

namespace DentalManagement.Domain.Payroll;

public sealed record StaffSalaryRecord(
    Guid Id,
    Guid UserId,
    decimal BaseSalary,
    DateOnly EffectiveFrom,
    DateOnly? EffectiveTo,
    string? Note,
    DateTimeOffset CreatedAt,
    Guid? CreatedBy,
    DateTimeOffset UpdatedAt,
    Guid? UpdatedBy);

public sealed record StaffBonus(
    Guid Id,
    Guid UserId,
    string Period,
    decimal Amount,
    string Category,
    string Reason,
    DateOnly AwardedAt,
    string Status,
    DateTimeOffset CreatedAt,
    Guid? CreatedBy,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? ApprovedAt,
    Guid? ApprovedBy,
    DateTimeOffset? PaidAt,
    Guid? PaidBy,
    string? VoidReason,
    DateTimeOffset? VoidedAt,
    Guid? VoidedBy);

public sealed record PayrollPeriod(
    string Period,
    string Status,
    decimal TotalSalary,
    decimal TotalBonus,
    decimal TotalNetPay,
    int ItemCount,
    DateTimeOffset? GeneratedAt,
    Guid? GeneratedBy,
    DateTimeOffset? LockedAt,
    Guid? LockedBy,
    DateTimeOffset? PaidAt,
    Guid? PaidBy,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record PayrollItem(
    Guid Id,
    string Period,
    Guid UserId,
    string FullName,
    string Email,
    decimal BaseSalary,
    decimal TotalBonus,
    decimal NetPay,
    IReadOnlyList<PayrollItemBonus> Bonuses,
    DateTimeOffset ComputedAt);

public sealed record PayrollItemBonus(
    Guid BonusId,
    decimal Amount,
    string Category,
    string Reason,
    DateOnly AwardedAt);

public static class BonusCategoryToken
{
    public const string Overtime = "overtime";
    public const string Performance = "performance";
    public const string Holiday = "holiday";
    public const string Other = "other";

    private static readonly string[] Values = [Overtime, Performance, Holiday, Other];

    public static IReadOnlyList<string> All => Values;

    public static bool IsValid(string? value) =>
        value is not null && Array.IndexOf(Values, value) >= 0;
}

public static class BonusStatusToken
{
    public const string Pending = "pending";
    public const string Approved = "approved";
    public const string Paid = "paid";
    public const string Void = "void";

    private static readonly string[] Values = [Pending, Approved, Paid, Void];

    public static IReadOnlyList<string> All => Values;

    public static bool IsValid(string? value) =>
        value is not null && Array.IndexOf(Values, value) >= 0;
}

public static class PeriodFormat
{
    public const string Pattern = @"^\d{4}-(0[1-9]|1[0-2])$";
    public static readonly Regex Regex = new(Pattern, RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static bool IsMatch(string? value) => value is not null && Regex.IsMatch(value);
}
