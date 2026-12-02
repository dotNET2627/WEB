using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Invoices.VietQr;

public sealed record BankCredit(string? BankBin, string? AccountNumber, string? Reference, decimal Amount,
    string? Currency, string? Memo, DateTimeOffset BankPaidAt);

public sealed record ResolveBankTransfer(Guid InvoiceId, Guid? ExistingPaymentId, string? Reason);

public sealed class TransferReconciliation(
    IInvoiceRepository invoices, IBankTransferReceiptRepository receipts, ITransactionRunner transactions,
    IAuditRepository audit, IClock clock)
{
    public async Task<Result<BankTransferReceipt>> ReceiveAsync(TransferChannel channel, BankCredit credit, CancellationToken ct)
    {
        var bankTime = BankTime(credit.BankPaidAt);
        var reference = NormalizeReference(credit.Reference);
        var memo = credit.Memo?.Trim() ?? "";
        if (reference is null || credit.BankBin != channel.BankBin || credit.AccountNumber != channel.AccountNumber ||
            credit.Currency != "VND" || !ValidWholeAmount(credit.Amount) || memo.Length > 500 ||
            bankTime <= DateTimeOffset.UnixEpoch || bankTime > clock.UtcNow.AddMinutes(5))
            return Result<BankTransferReceipt>.Failure("transfer.invalid_credit", "Thông tin giao dịch ghi Có không hợp lệ.");

        var id = ReceiptId(channel, reference);
        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                var previous = await receipts.GetAsync(id, token);
                if (previous?.BankPaidAt is not null)
                    return previous.ClinicId == channel.ClinicId && previous.BankPaidAt == bankTime &&
                        previous.Amount == credit.Amount && previous.Memo == memo
                        ? Result<BankTransferReceipt>.Success(previous)
                        : Conflict();
                if (previous is not null && previous.ClinicId != channel.ClinicId) return Conflict();

                var receipt = new BankTransferReceipt(id, channel.ClinicId, reference, credit.Amount, memo,
                    bankTime, clock.UtcNow, BankTransferReceipt.NeedsReview, InvoiceId: previous?.InvoiceId, PaymentId: previous?.PaymentId);
                receipt = await EvaluateAsync(receipt, previous, token);
                if (previous is null) await receipts.AddAsync(receipt, token);
                else await receipts.ReplaceAsync(receipt, token);
                await WriteAuditAsync(receipt, Guid.Empty, "bank_transfer.receive", null, token);
                return Result<BankTransferReceipt>.Success(receipt);
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            // The other transaction may have reserved the reference for a manual payment.
            // Re-read it in a new transaction, never append to the old transaction.
            return await ReceiveAfterRaceAsync(channel, credit, id, ct);
        }
    }

    private async Task<Result<BankTransferReceipt>> ReceiveAfterRaceAsync(TransferChannel channel, BankCredit credit, string id, CancellationToken ct)
    {
        var winner = await receipts.GetAsync(id, ct);
        if (winner is null || winner.ClinicId != channel.ClinicId) return Conflict();
        if (winner.BankPaidAt is null) return await ReceiveAsync(channel, credit, ct);
        return winner.BankPaidAt == BankTime(credit.BankPaidAt) && winner.Amount == credit.Amount &&
            winner.Memo == (credit.Memo?.Trim() ?? "") ? Result<BankTransferReceipt>.Success(winner) : Conflict();
    }

    public async Task<Result> RecordManualAsync(TransferChannel channel, Guid invoiceId, decimal amount,
        string? referenceValue, string? note, CancellationToken ct)
    {
        var reference = NormalizeReference(referenceValue);
        if (reference is null || !ValidWholeAmount(amount))
            return Result.Failure("transfer.reference_required", "Nhập số tiền VND và mã giao dịch ngân hàng để ghi nhận chuyển khoản tại chi nhánh này.");

        var id = ReceiptId(channel, reference);
        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                if (await receipts.GetAsync(id, token) is { } existing)
                    return existing.ClinicId == channel.ClinicId && existing.InvoiceId == invoiceId &&
                        existing.Amount == amount && existing.Status is BankTransferReceipt.Manual or BankTransferReceipt.Applied or BankTransferReceipt.Matched
                        ? Result.Success()
                        : Result.Failure("transfer.reference_conflict", "Mã giao dịch đã tồn tại. Kiểm tra danh sách đối soát.");

                var invoice = await invoices.GetByIdAsync(invoiceId, token);
                if (invoice is null || invoice.ClinicId != channel.ClinicId)
                    return Result.Failure("invoice.not_found", "Không tìm thấy hóa đơn tại chi nhánh.");
                if (reference == TransferMemo.ForInvoice(invoice.Id))
                    return Result.Failure("transfer.reference_required", "Nhập mã giao dịch từ ngân hàng thay cho nội dung trên mã QR.");

                if ((await invoices.FindByTransferReferenceAsync(channel.ClinicId, reference, token)).Count != 0)
                    return Result.Failure("transfer.reference_conflict", "Mã giao dịch đã được ghi trên một hóa đơn tại chi nhánh.");

                var now = clock.UtcNow;
                var paymentId = Guid.NewGuid();
                var result = invoice.RegisterPayment(new(amount, "Transfer", now, reference, note, paymentId));
                if (result.IsFailure) return result;
                await invoices.ReplaceAsync(invoice, token);
                await receipts.AddAsync(new(id, channel.ClinicId, reference, amount, null, null, now,
                    BankTransferReceipt.Manual, InvoiceId: invoice.Id, PaymentId: paymentId), token);
                return Result.Success();
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            var winner = await receipts.GetAsync(id, ct);
            return winner is not null && winner.ClinicId == channel.ClinicId && winner.InvoiceId == invoiceId &&
                winner.Amount == amount && winner.Status is BankTransferReceipt.Manual or BankTransferReceipt.Applied or BankTransferReceipt.Matched
                ? Result.Success()
                : Result.Failure("transfer.reference_conflict", "Mã giao dịch đã tồn tại. Kiểm tra danh sách đối soát.");
        }
    }

    public async Task<Result<BankTransferReceipt>> ResolveAsync(Guid clinicId, Guid actorId, string id,
        ResolveBankTransfer request, CancellationToken ct)
    {
        var reason = request.Reason?.Trim();
        if (reason is not { Length: >= 3 and <= 500 } || request.InvoiceId == Guid.Empty)
            return Result<BankTransferReceipt>.Failure("transfer.resolve_invalid", "Chọn hóa đơn và ghi lý do đối soát.");

        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                var receipt = await receipts.GetAsync(id, token);
                if (receipt is null || receipt.ClinicId != clinicId)
                    return Result<BankTransferReceipt>.Failure("transfer.not_found", "Không tìm thấy giao dịch tại chi nhánh.");
                if (receipt.Status != BankTransferReceipt.NeedsReview || receipt.BankPaidAt is null)
                    return Result<BankTransferReceipt>.Failure("transfer.reference_conflict", "Giao dịch đã được xử lý.");

                var invoice = await invoices.GetByIdAsync(request.InvoiceId, token);
                if (invoice is null || invoice.ClinicId != clinicId)
                    return Result<BankTransferReceipt>.Failure("invoice.not_found", "Không tìm thấy hóa đơn tại chi nhánh.");

                if (receipt.PaymentId.HasValue &&
                    (receipt.InvoiceId != request.InvoiceId || receipt.PaymentId != request.ExistingPaymentId))
                    return Result<BankTransferReceipt>.Failure("transfer.payment_claimed", "Giao dịch đã ghi trên hóa đơn. Kiểm tra khoản thu đã ghi trước khi xử lý.");

                BankTransferReceipt resolved;
                if (request.ExistingPaymentId is { } paymentId)
                {
                    var payment = invoice.Payments.SingleOrDefault(item => item.Id == paymentId && IsTransfer(item));
                    if (payment is null || payment.Amount != receipt.Amount ||
                        NormalizeReference(payment.Reference) is { } postedReference && postedReference != receipt.Reference ||
                        receipt.PaymentId != paymentId && await receipts.PaymentIsLinkedAsync(paymentId, token))
                        return Result<BankTransferReceipt>.Failure("transfer.payment_mismatch", "Khoản thu đã ghi không khớp giao dịch ngân hàng.");
                    resolved = Complete(receipt, invoice, paymentId, BankTransferReceipt.Matched);
                }
                else
                {
                    if ((await invoices.FindByTransferReferenceAsync(clinicId, receipt.Reference, token)).Count != 0)
                        return Result<BankTransferReceipt>.Failure("transfer.payment_claimed", "Mã giao dịch đã được ghi. Chọn khoản thu đã ghi để đối soát.");
                    var posted = await ApplyAsync(receipt, invoice, token);
                    if (posted.Status != BankTransferReceipt.Applied)
                        return Result<BankTransferReceipt>.Failure("transfer.payment_mismatch", "Hóa đơn không còn đủ số tiền phải thu.");
                    resolved = posted;
                }

                await receipts.ReplaceAsync(resolved, token);
                await WriteAuditAsync(resolved, actorId, "bank_transfer.resolve", reason, token);
                return Result<BankTransferReceipt>.Success(resolved);
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            return Conflict();
        }
    }

    private async Task<BankTransferReceipt> EvaluateAsync(BankTransferReceipt receipt, BankTransferReceipt? previous, CancellationToken ct)
    {
        if (TransferMemo.InvoiceId(receipt.Memo) is not { } invoiceId)
            return receipt with { ReviewReason = "memo_unmatched" };
        var invoice = await invoices.GetByIdAsync(invoiceId, ct);
        if (invoice is null || invoice.ClinicId != receipt.ClinicId)
            return receipt with { ReviewReason = "invoice_missing" };
        if (previous is not null)
            return previous.InvoiceId == invoice.Id && previous.Amount == receipt.Amount && previous.PaymentId is { } existing
                ? Complete(receipt, invoice, existing, BankTransferReceipt.Matched)
                : receipt with { ReviewReason = "manual_mismatch" };

        receipt = receipt with { InvoiceId = invoice.Id };
        var ledger = await invoices.FindByTransferReferenceAsync(receipt.ClinicId, receipt.Reference, ct);
        if (ledger.Any(entry => entry.Id != invoice.Id))
            return receipt with { ReviewReason = "reference_on_another_invoice" };
        var existingPayments = TransfersWithReference(invoice, receipt.Reference);
        if (existingPayments.Length > 0)
        {
            if (existingPayments.Length == 1 && existingPayments[0].Amount == receipt.Amount &&
                existingPayments[0].Id is { } paymentId && !await receipts.PaymentIsLinkedAsync(paymentId, ct))
                return Complete(receipt, invoice, paymentId, BankTransferReceipt.Matched);

            return receipt with { ReviewReason = "payment_mismatch" };
        }

        var priorTransfers = invoice.Payments.Where(IsTransfer).ToArray();
        if (priorTransfers.Length > 0)
        {
            var confirmed = await receipts.ConfirmedPaymentsAsync(invoice.Id, ct);
            if (priorTransfers.Any(payment => payment.Id is not { } id || !confirmed.Contains(id)))
                return receipt with { ReviewReason = "manual_unconfirmed" };
        }

        return await ApplyAsync(receipt, invoice, ct);
    }

    private async Task<BankTransferReceipt> ApplyAsync(BankTransferReceipt receipt, Invoice invoice, CancellationToken ct)
    {
        var paymentId = Guid.NewGuid();
        var result = invoice.RegisterPayment(new(receipt.Amount, "Transfer", clock.UtcNow,
            receipt.Reference, "Đối soát VietQR", paymentId));
        if (result.IsFailure) return receipt with { ReviewReason = result.Error!.Code };
        await invoices.ReplaceAsync(invoice, ct);
        return Complete(receipt, invoice, paymentId, BankTransferReceipt.Applied);
    }

    private BankTransferReceipt Complete(BankTransferReceipt receipt, Invoice invoice, Guid paymentId, string status) =>
        receipt with { InvoiceId = invoice.Id, PaymentId = paymentId, Status = status, ReviewReason = null, UpdatedAt = clock.UtcNow };

    private Task WriteAuditAsync(BankTransferReceipt receipt, Guid actorId, string operation, string? reason, CancellationToken ct) =>
        audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, actorId, null, operation, "bank_transfer", receipt.InvoiceId,
            reason, null, JsonSerializer.Serialize(new { receipt.Id, receipt.Amount, receipt.Status, receipt.PaymentId, receipt.ReviewReason }),
            receipt.ClinicId), ct);

    private static Payment[] TransfersWithReference(Invoice invoice, string reference) =>
        invoice.Payments.Where(payment => IsTransfer(payment) && NormalizeReference(payment.Reference) == reference).ToArray();

    private static bool IsTransfer(Payment payment) => payment.Amount > 0 && !payment.RefundedPaymentId.HasValue &&
        string.Equals(payment.Method?.Trim(), "Transfer", StringComparison.OrdinalIgnoreCase);

    private static string? NormalizeReference(string? value)
    {
        var reference = value?.Trim();
        return reference is { Length: >= 1 and <= 150 } && reference.All(ch => ch is >= ' ' and <= '~')
            ? reference.ToUpperInvariant() : null;
    }

    private static bool ValidWholeAmount(decimal amount) => amount > 0 && amount <= long.MaxValue && decimal.Truncate(amount) == amount;

    private static string ReceiptId(TransferChannel channel, string reference) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{channel.BankBin}:{channel.AccountNumber}:{reference}")));

    private static DateTimeOffset BankTime(DateTimeOffset value) =>
        DateTimeOffset.FromUnixTimeMilliseconds(value.ToUnixTimeMilliseconds());

    private static Result<BankTransferReceipt> Conflict() =>
        Result<BankTransferReceipt>.Failure("transfer.reference_conflict", "Mã giao dịch đã được dùng cho một giao dịch khác.");
}
