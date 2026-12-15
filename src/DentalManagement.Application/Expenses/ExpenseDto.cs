namespace DentalManagement.Application.Expenses;

public sealed record ExpenseDto(
    Guid Id,
    Guid ClinicId,
    string Category,
    decimal Amount,
    DateTimeOffset ExpenseDate,
    string? Description,
    string? Reference,
    Guid? CreatedBy,
    string Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record ExpenseSummaryDto(
    Guid Id,
    string Category,
    decimal Amount,
    DateTimeOffset ExpenseDate,
    string? Description,
    string Status);