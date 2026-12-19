using System.Buffers.Binary;
using System.Security.Cryptography;
using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Billing;

public enum InvoiceStatus
{
    Unpaid,
    PartiallyPaid,
    Paid,
    Cancelled
}

public sealed class Invoice : AuditableEntity
{
    private readonly List<InvoiceLine> _lines = [];
    private readonly List<Payment> _payments = [];

    public Invoice(
        Guid id,
        Guid patientId,
        Guid clinicId,
        string invoiceNumber,
        Guid? appointmentId = null,
        string? notes = null)
        : base(id)
    {
        if (string.IsNullOrWhiteSpace(invoiceNumber))
            throw new ArgumentException("Invoice number is required.", nameof(invoiceNumber));

        PatientId = patientId;
        ClinicId = clinicId;
        InvoiceNumber = invoiceNumber.Trim();
        AppointmentId = appointmentId;
        Notes = notes?.Trim();
        IssuedAt = DateTimeOffset.UtcNow;
    }

    public Guid PatientId { get; private set; }
    public Guid ClinicId { get; private set; }
    public string InvoiceNumber { get; private set; }

    /// <summary>Optional link to the appointment this invoice was generated from.</summary>
    public Guid? AppointmentId { get; private set; }

    public InvoiceStatus Status { get; private set; } = InvoiceStatus.Unpaid;
    public decimal DiscountAmount { get; private set; }
    public decimal DiscountPercent { get; private set; }
    public string? AppliedPromoCode { get; private set; }
    public string? Notes { get; private set; }
    public DateTimeOffset IssuedAt { get; private set; }

    public decimal SubTotal => _lines.Sum(l => l.Amount);
    public decimal DiscountValue => DiscountPercent > 0
        ? Math.Round(SubTotal * DiscountPercent / 100, 2)
        : DiscountAmount;
    public decimal TotalAmount => Math.Max(0, SubTotal - DiscountValue);
    public decimal PaidAmount => _payments.Sum(p => p.Amount);
    public decimal OutstandingAmount => Math.Max(0, TotalAmount - PaidAmount);
    public bool IsPartiallyPaid => Status == InvoiceStatus.PartiallyPaid;

    public IReadOnlyList<InvoiceLine> Lines => _lines.AsReadOnly();
    public IReadOnlyList<Payment> Payments => _payments.AsReadOnly();

    // ── Mutations ─────────────────────────────────────────────────────────────

    public Result AddLine(InvoiceLine line)
    {
        if (Status == InvoiceStatus.Cancelled)
            return Result.Failure("invoice.cancelled", "Hóa đơn đã hủy không thể chỉnh sửa.");
        if (Status == InvoiceStatus.Paid)
            return Result.Failure("invoice.paid", "Hóa đơn đã thanh toán không thể thêm dòng.");
        if (string.IsNullOrWhiteSpace(line.Description))
            return Result.Failure("invoice.line_description", "Mô tả dòng dịch vụ không được để trống.");
        if (line.Quantity <= 0)
            return Result.Failure("invoice.line_quantity", "Số lượng dịch vụ phải lớn hơn 0.");
        if (line.UnitPrice < 0)
            return Result.Failure("invoice.line_unit_price", "Đơn giá dịch vụ không được là số âm.");

        _lines.Add(line);
        Touch();
        return Result.Success();
    }

    public Result SetDiscount(decimal discountAmount = 0, decimal discountPercent = 0)
    {
        if (Status == InvoiceStatus.Cancelled)
            return Result.Failure("invoice.cancelled", "Hóa đơn đã hủy không thể chỉnh sửa.");
        if (Status != InvoiceStatus.Unpaid)
            return Result.Failure("invoice.already_has_payments", "Chỉ được thay đổi chiết khấu khi hóa đơn chưa thanh toán.");
        if (discountAmount < 0 || discountPercent < 0 || discountPercent > 100)
            return Result.Failure("invoice.invalid_discount", "Giá trị chiết khấu không hợp lệ.");
        if (discountAmount > 0 && discountPercent > 0)
            return Result.Failure("invoice.invalid_discount", "Chỉ được dùng một trong hai: chiết khấu tiền mặt hoặc phần trăm.");

        DiscountAmount = discountAmount;
        DiscountPercent = discountPercent;
        AppliedPromoCode = null;
        Touch();
        return Result.Success();
    }

    public Result ClearDiscount() => SetDiscount(0, 0);

    public Result ApplyPromotion(string promoCode, decimal discountAmount)
    {
        var result = SetDiscount(discountAmount);
        if (result.IsSuccess)
            AppliedPromoCode = promoCode;
        return result;
    }

    public static bool IsDebtReceipt(Payment payment) =>
        payment.Amount == 0 && !payment.RefundedPaymentId.HasValue &&
        payment.Receipt is { Allocations.Count: > 0 } detail &&
        detail.Allocations.All(line => line.Amount == 0);

    public Result RegisterPayment(Payment payment)
    {
        if (Status == InvoiceStatus.Cancelled)
            return Result.Failure("invoice.cancelled", "Hóa đơn đã hủy không thể nhận thanh toán.");
        if (Status == InvoiceStatus.Paid)
            return Result.Failure("invoice.paid", "Hóa đơn đã thanh toán đầy đủ.");
        if ((payment.Amount <= 0 && !IsDebtReceipt(payment)) || payment.RefundedPaymentId.HasValue)
            return Result.Failure("invoice.invalid_payment", "Số tiền thanh toán phải lớn hơn 0.");
        if (payment.Amount > OutstandingAmount)
            return Result.Failure("invoice.overpayment",
                $"Số tiền ({payment.Amount:N0}đ) vượt quá còn lại ({OutstandingAmount:N0}đ).");

        var paymentId = payment.Id is { } id && id != Guid.Empty ? id : Guid.NewGuid();
        _payments.Add(payment with { Id = paymentId });
        if (payment.Amount > 0)
            Status = OutstandingAmount <= 0.01m ? InvoiceStatus.Paid : InvoiceStatus.PartiallyPaid;
        Touch();
        return Result.Success();
    }

    public Result<Payment> RecordRefund(Guid refundId, Guid paymentId, decimal amount, string reason, string? reference,
        Guid actorId, DateTimeOffset recordedAt)
    {
        if (refundId == Guid.Empty || paymentId == Guid.Empty || actorId == Guid.Empty ||
            amount <= 0 || decimal.Round(amount, 2) != amount ||
            string.IsNullOrWhiteSpace(reason) || reason.Length > 1000 || reference?.Length > 150)
            return Result<Payment>.Failure("invoice.invalid_refund", "Nhập số tiền hoàn hợp lệ và lý do hoàn tiền.");
        reason = reason.Trim();
        reference = string.IsNullOrWhiteSpace(reference) ? null : reference.Trim();

        if (_payments.Find(payment => payment.Id == refundId) is { } existing)
        {
            return existing.RefundedPaymentId == paymentId && existing.Amount == -amount &&
                existing.Note == reason && existing.Reference == reference && existing.RefundedBy == actorId
                ? Result<Payment>.Success(existing)
                : Result<Payment>.Failure("invoice.refund_request_conflict", "Mã yêu cầu đã được dùng cho giao dịch khác.");
        }

        var original = _payments.Find(payment => payment.Id == paymentId && !payment.RefundedPaymentId.HasValue && payment.Amount > 0);
        if (original is null)
            return Result<Payment>.Failure("invoice.payment_not_found", "Không tìm thấy giao dịch thanh toán gốc.");

        if (original.Method is not { } originalMethod ||
            originalMethod.ToUpperInvariant() is not ("CASH" or "CARD" or "TRANSFER"))
            return Result<Payment>.Failure("invoice.refund_method", "Hoàn tiền áp dụng cho tiền mặt, chuyển khoản hoặc thẻ.");
        var isCash = originalMethod.Equals("Cash", StringComparison.OrdinalIgnoreCase);
        if (!isCash && reference is null)
            return Result<Payment>.Failure("invoice.refund_reference_required", "Nhập mã tham chiếu hoàn tiền từ ngân hàng hoặc cổng thẻ.");
        if (!isCash && _payments.Any(payment => payment.RefundedPaymentId.HasValue &&
            string.Equals(payment.Method, originalMethod, StringComparison.OrdinalIgnoreCase) &&
            string.Equals(payment.Reference, reference, StringComparison.OrdinalIgnoreCase)))
            return Result<Payment>.Failure("invoice.refund_reference_conflict", "Mã tham chiếu hoàn tiền này đã được ghi trên hóa đơn.");

        var remaining = original.Amount + _payments.Where(payment => payment.RefundedPaymentId == paymentId).Sum(payment => payment.Amount);
        if (amount > remaining)
            return Result<Payment>.Failure("invoice.refund_exceeds_payment", "Số tiền hoàn vượt số tiền còn lại trên giao dịch gốc.");

        var refund = new Payment(-amount, originalMethod, recordedAt, reference, reason, refundId, paymentId, actorId);
        _payments.Add(refund);
        if (Status != InvoiceStatus.Cancelled)
            Status = PaidAmount <= 0 ? InvoiceStatus.Unpaid : InvoiceStatus.PartiallyPaid;
        Touch();
        return Result<Payment>.Success(refund);
    }

    public Result CorrectPayment(Guid paymentId, Payment? replacement)
    {
        var index = _payments.FindIndex(p => p.Id == paymentId);
        if (index < 0 || Status == InvoiceStatus.Cancelled)
            return Result.Failure("invoice.payment_not_found", "Không tìm thấy phiếu thu trên hóa đơn đang sử dụng.");
        var old = _payments[index];
        if ((old.Amount <= 0 && !IsDebtReceipt(old)) || old.RefundedPaymentId.HasValue || _payments.Any(p => p.RefundedPaymentId == paymentId))
            return Result.Failure("invoice.refunded", "Không thể thay đổi giao dịch đã liên quan đến hoàn tiền.");
        if (replacement is null)
            _payments.RemoveAt(index);
        else
        {
            if (replacement.Id != paymentId || replacement.RefundedPaymentId.HasValue || (replacement.Amount <= 0 && !IsDebtReceipt(replacement)) ||
                replacement.Amount > old.Amount + OutstandingAmount)
                return Result.Failure("invoice.overpayment", "Số tiền mới không hợp lệ hoặc vượt quá công nợ.");
            _payments[index] = replacement;
        }
        Status = PaidAmount <= 0 ? InvoiceStatus.Unpaid :
            OutstandingAmount <= 0.01m ? InvoiceStatus.Paid : InvoiceStatus.PartiallyPaid;
        Touch();
        return Result.Success();
    }

    public Result Cancel()
    {
        if (Status == InvoiceStatus.Paid)
            return Result.Failure("invoice.paid", "Không thể hủy hóa đơn đã thanh toán đầy đủ.");
        if (Status == InvoiceStatus.Cancelled)
            return Result.Failure("invoice.cancelled", "Hóa đơn đã được hủy rồi.");

        Status = InvoiceStatus.Cancelled;
        Touch();
        return Result.Success();
    }

    public static Invoice Rehydrate(
        Guid id,
        Guid patientId,
        Guid clinicId,
        string invoiceNumber,
        Guid? appointmentId,
        InvoiceStatus status,
        decimal discountAmount,
        decimal discountPercent,
        string? notes,
        DateTimeOffset issuedAt,
        DateTimeOffset createdAt,
        DateTimeOffset updatedAt,
        IEnumerable<InvoiceLine> lines,
        IEnumerable<Payment> payments,
        string? appliedPromoCode = null)
    {
        var inv = new Invoice(id, patientId, clinicId, invoiceNumber, appointmentId, notes)
        {
            Status = status,
            DiscountAmount = discountAmount,
            DiscountPercent = discountPercent,
            AppliedPromoCode = appliedPromoCode,
            IssuedAt = issuedAt
        };
        inv._lines.AddRange(lines);
        inv._payments.AddRange(payments.Select((payment, index) =>
            payment.Id is { } paymentId && paymentId != Guid.Empty ? payment : payment with { Id = LegacyPaymentId(id, index) }));
        inv.SetAuditDates(createdAt, updatedAt);
        return inv;
    }

    private static Guid LegacyPaymentId(Guid invoiceId, int index)
    {
        // Old receipts had no ID. An invoice and its append-only ledger position identify them.
        Span<byte> key = stackalloc byte[20];
        invoiceId.TryWriteBytes(key);
        BinaryPrimitives.WriteInt32LittleEndian(key[16..], index);
        Span<byte> hash = stackalloc byte[32];
        SHA256.HashData(key, hash);
        return new Guid(hash[..16]);
    }
}

/// <summary>One line in an invoice — maps to a service, treatment step, or free-text item.</summary>
public sealed record InvoiceLine(
    string Description,
    int Quantity,
    decimal UnitPrice,
    Guid? ServiceId = null,
    string? ToothNumber = null,
    Guid? TreatmentStepId = null,
    Guid? DoctorId = null)
{
    public decimal Amount => Quantity * UnitPrice;
}

public sealed record Payment(
    decimal Amount,
    string Method,
    DateTimeOffset PaidAt,
    string? Reference = null,
    string? Note = null,
    Guid? Id = null,
    Guid? RefundedPaymentId = null,
    Guid? RefundedBy = null,
    ReceiptDetail? Receipt = null);

public sealed record ReceiptDetail(Guid ReceiptId, Guid CollectorId, string? Source,
    IReadOnlyList<ReceiptAllocation> Allocations, string? ImageKey);

// Invoice lines are append-only. The position distinguishes even two identical services.
public sealed record ReceiptAllocation(int LineIndex, decimal Amount, string? Note,
    Guid? DoctorId = null, string? DoctorName = null, bool CatalogSale = false, bool Confirmed = false);
