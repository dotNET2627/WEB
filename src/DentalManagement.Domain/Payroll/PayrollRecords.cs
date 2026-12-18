namespace DentalManagement.Domain.Payroll;

public sealed record StaffSalary(
    Guid UserId,
    decimal BaseSalary,
    DateTimeOffset UpdatedAt,
    Guid? UpdatedBy);

public sealed record StaffBonus(
    Guid Id,
    Guid UserId,
    decimal Amount,
    string Reason,
    DateTimeOffset AwardedAt,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    Guid? CreatedBy);
