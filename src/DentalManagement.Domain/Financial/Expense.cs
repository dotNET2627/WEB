using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Financial;

/// <summary>
/// Represents an operational expense/payout voucher of the clinic.
/// </summary>
public sealed class Expense : AuditableEntity
{
    public static readonly IReadOnlySet<string> AllowedPaymentMethods =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Cash", "Transfer", "Card", "Other" };

    public Expense(
        Guid id,
        Guid clinicId,
        ExpenseCategory category,
        decimal amount,
        DateTimeOffset expenseDate,
        string? description = null,
        string? reference = null,
        Guid? createdBy = null,
        string? voucherNumber = null,
        string? payee = null,
        string? paymentMethod = null,
        ExpensePaymentStatus paymentStatus = ExpensePaymentStatus.Paid,
        ExpenseSourceType sourceType = ExpenseSourceType.Manual,
        Guid? sourceId = null,
        string? sourceReference = null)
        : base(id)
    {
        if (clinicId == Guid.Empty)
            throw new ArgumentException("ClinicId is required.", nameof(clinicId));

        if (amount <= 0)
            throw new ArgumentException("Expense amount must be greater than zero.", nameof(amount));

        ClinicId = clinicId;
        VoucherNumber = string.IsNullOrWhiteSpace(voucherNumber)
            ? GenerateFallbackVoucherNumber(id)
            : voucherNumber.Trim();
        Category = category;
        Amount = amount;
        ExpenseDate = expenseDate.ToUniversalTime();
        Description = TrimOrNull(description);
        Reference = TrimOrNull(reference);
        Payee = TrimOrNull(payee);
        PaymentMethod = NormalizePaymentMethod(paymentMethod);
        CreatedBy = createdBy;
        Status = ExpenseStatus.Active;
        PaymentStatus = paymentStatus;
        SourceType = sourceType;
        SourceId = sourceId;
        SourceReference = TrimOrNull(sourceReference);
    }

    public Guid ClinicId { get; private set; }
    public string VoucherNumber { get; private set; }
    public ExpenseCategory Category { get; private set; }
    public decimal Amount { get; private set; }
    public DateTimeOffset ExpenseDate { get; private set; }
    public string? Description { get; private set; }
    public string? Reference { get; private set; }
    public string? Payee { get; private set; }
    public string PaymentMethod { get; private set; }
    public Guid? CreatedBy { get; private set; }
    public ExpenseStatus Status { get; private set; }
    public ExpensePaymentStatus PaymentStatus { get; private set; }
    public ExpenseSourceType SourceType { get; private set; }
    public Guid? SourceId { get; private set; }
    public string? SourceReference { get; private set; }

    public static string GenerateFallbackVoucherNumber(Guid id) =>
        $"PC-{id.ToString("N")[..8].ToUpperInvariant()}";

    public static bool IsValidPaymentMethod(string? method) =>
        string.IsNullOrWhiteSpace(method) || AllowedPaymentMethods.Contains(method.Trim());

    public static string NormalizePaymentMethod(string? method)
    {
        if (string.IsNullOrWhiteSpace(method)) return "Cash";
        var trimmed = method.Trim();
        if (trimmed.Equals("Cash", StringComparison.OrdinalIgnoreCase)) return "Cash";
        if (trimmed.Equals("Transfer", StringComparison.OrdinalIgnoreCase)) return "Transfer";
        if (trimmed.Equals("Card", StringComparison.OrdinalIgnoreCase)) return "Card";
        if (trimmed.Equals("Other", StringComparison.OrdinalIgnoreCase)) return "Other";
        return "Cash";
    }

    private static string? TrimOrNull(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// Updates the expense details. Only allowed for Active expenses.
    /// Amount cannot be changed directly on StockReceipt-linked vouchers so inventory stays in sync.
    /// </summary>
    public Result UpdateDetails(
        ExpenseCategory category,
        decimal amount,
        DateTimeOffset expenseDate,
        string? description,
        string? reference,
        string? payee = null,
        string? paymentMethod = null,
        ExpensePaymentStatus? paymentStatus = null)
    {
        if (Status == ExpenseStatus.Cancelled)
            return Result.Failure("expense.cancelled", "Phiếu chi đã hủy không thể chỉnh sửa.");

        if (amount <= 0)
            return Result.Failure("expense.invalid_amount", "Số tiền phiếu chi phải lớn hơn 0.");

        if (!IsValidPaymentMethod(paymentMethod))
            return Result.Failure("expense.invalid_payment_method", "Phương thức thanh toán không hợp lệ.");

        if (SourceType == ExpenseSourceType.StockReceipt && amount != Amount)
            return Result.Failure(
                "expense.source_managed_amount",
                "Số tiền phiếu chi nhập kho được đồng bộ tự động từ phiếu nhập kho. Vui lòng chỉnh sửa tại phiếu nhập kho.");

        Category = category;
        Amount = amount;
        ExpenseDate = expenseDate.ToUniversalTime();
        Description = TrimOrNull(description);
        Reference = TrimOrNull(reference);
        if (payee is not null) Payee = TrimOrNull(payee);
        if (paymentMethod is not null) PaymentMethod = NormalizePaymentMethod(paymentMethod);
        if (paymentStatus.HasValue) PaymentStatus = paymentStatus.Value;
        Touch();
        return Result.Success();
    }

    /// <summary>
    /// Synchronizes an expense voucher linked to a stock receipt inside the warehouse transaction.
    /// </summary>
    public Result SyncFromStockReceipt(
        decimal amount,
        DateTimeOffset expenseDate,
        string? payee,
        string? description,
        string? reference,
        string? sourceReference,
        ExpensePaymentStatus paymentStatus,
        string? paymentMethod = null)
    {
        if (SourceType != ExpenseSourceType.StockReceipt)
            return Result.Failure("expense.invalid_source", "Phiếu chi không liên kết với phiếu nhập kho.");

        if (amount <= 0)
        {
            Status = ExpenseStatus.Cancelled;
            Touch();
            return Result.Success();
        }

        Category = ExpenseCategory.Supplies;
        Amount = amount;
        ExpenseDate = expenseDate.ToUniversalTime();
        Payee = TrimOrNull(payee);
        Description = TrimOrNull(description);
        Reference = TrimOrNull(reference);
        SourceReference = TrimOrNull(sourceReference);
        PaymentStatus = paymentStatus;
        if (!string.IsNullOrWhiteSpace(paymentMethod) && IsValidPaymentMethod(paymentMethod))
            PaymentMethod = NormalizePaymentMethod(paymentMethod);
        Status = ExpenseStatus.Active;
        Touch();
        return Result.Success();
    }

    /// <summary>
    /// Cancels (soft deletes) the expense. Preserves audit trail.
    /// </summary>
    public Result Cancel()
    {
        if (Status == ExpenseStatus.Cancelled)
            return Result.Failure("expense.already_cancelled", "Phiếu chi đã được hủy trước đó.");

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
        DateTimeOffset updatedAt,
        string? voucherNumber = null,
        string? payee = null,
        string? paymentMethod = null,
        ExpensePaymentStatus paymentStatus = ExpensePaymentStatus.Paid,
        ExpenseSourceType sourceType = ExpenseSourceType.Manual,
        Guid? sourceId = null,
        string? sourceReference = null)
    {
        var expense = new Expense(
            id,
            clinicId,
            category,
            amount,
            expenseDate,
            description,
            reference,
            createdBy,
            voucherNumber,
            payee,
            paymentMethod,
            paymentStatus,
            sourceType,
            sourceId,
            sourceReference)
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

public enum ExpensePaymentStatus
{
    Paid,
    Unpaid
}

public enum ExpenseSourceType
{
    Manual,
    StockReceipt
}
