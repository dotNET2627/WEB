using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Financial;

/// <summary>
/// Represents an operational expense/payout of the clinic.
/// </summary>
public sealed class Expense : AuditableEntity
{
    public Expense(
        Guid id,
        Guid clinicId,
        ExpenseCategory category,
        decimal amount,
        DateTimeOffset expenseDate,
        string? description = null,
        string? reference = null,
        Guid? createdBy = null)
        : base(id)
    {
        if (clinicId == Guid.Empty)
            throw new ArgumentException("ClinicId is required.", nameof(clinicId));

        if (amount <= 0)
            throw new ArgumentException("Expense amount must be greater than zero.", nameof(amount));

        ClinicId = clinicId;
        Category = category;
        Amount = amount;
        ExpenseDate = expenseDate;
        Description = description?.Trim();
        Reference = reference?.Trim();
        CreatedBy = createdBy;
        Status = ExpenseStatus.Active;
    }

    public Guid ClinicId { get; private set; }
    public ExpenseCategory Category { get; private set; }
    public decimal Amount { get; private set; }
    public DateTimeOffset ExpenseDate { get; private set; }
    public string? Description { get; private set; }
    public string? Reference { get; private set; }
    public Guid? CreatedBy { get; private set; }
    public ExpenseStatus Status { get; private set; }

    /// <summary>
    /// Updates the expense details. Only allowed for Active expenses.
    /// </summary>
    public Result UpdateDetails(
        ExpenseCategory category,
        decimal amount,
        DateTimeOffset expenseDate,
        string? description,
        string? reference)
    {
        if (Status == ExpenseStatus.Cancelled)
            return Result.Failure("expense.cancelled", "Chi phí đã hủy không thể chỉnh sửa.");

        if (amount <= 0)
            return Result.Failure("expense.invalid_amount", "Số tiền chi phí phải lớn hơn 0.");

        Category = category;
        Amount = amount;
        ExpenseDate = expenseDate;
        Description = description?.Trim();
        Reference = reference?.Trim();
        Touch();
        return Result.Success();
    }

    /// <summary>
    /// Cancels (soft deletes) the expense. Preserves audit trail.
    /// </summary>
    public Result Cancel()
    {
        if (Status == ExpenseStatus.Cancelled)
            return Result.Failure("expense.already_cancelled", "Chi phí đã được hủy trước đó.");

        Status = ExpenseStatus.Cancelled;
        Touch();
        return Result.Success();
    }

    public static Expense Rehydrate(
        Guid id,
        Guid clinicId,
        ExpenseCategory category,
        decimal amount,
        DateTimeOffset expenseDate,
        string? description,
        string? reference,
        Guid? createdBy,
        ExpenseStatus status,
        DateTimeOffset createdAt,
        DateTimeOffset updatedAt)
    {
        var expense = new Expense(id, clinicId, category, amount, expenseDate, description, reference, createdBy)
        {
            Status = status
        };
        expense.SetAuditDates(createdAt, updatedAt);
        return expense;
    }
}

public enum ExpenseStatus
{
    Active,
    Cancelled
}