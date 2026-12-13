using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.VietQr;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Invoices.RecordPayment;

public sealed class RecordPaymentHandler
    : ICommandHandler<RecordPaymentCommand, Result>
{
    private readonly IInvoiceRepository _invoices;
    private readonly ITransactionRunner _tx;

    private readonly TransferReconciliationOptions _options;
    private readonly TransferReconciliation _reconciliation;

    private static readonly HashSet<string> AllowedMethods = new(StringComparer.OrdinalIgnoreCase)
    {
        "Cash", "Card", "Transfer", "Insurance", "Other"
    };

    public RecordPaymentHandler(IInvoiceRepository invoices, ITransactionRunner tx,
        TransferReconciliationOptions options, TransferReconciliation reconciliation)
    {
        _invoices = invoices;
        _tx = tx;
        _options = options;
        _reconciliation = reconciliation;
    }

    public Task<Result> Handle(RecordPaymentCommand command, CancellationToken cancellationToken)
    {
        var method = command.Method?.Trim();
        if (string.IsNullOrEmpty(method))
            return Task.FromResult(Result.Failure("invoice.invalid_payment_method", "Chọn phương thức thanh toán."));
        if (!AllowedMethods.Contains(method))
            return Task.FromResult(Result.Failure("invoice.invalid_payment_method", "Phương thức thanh toán không hợp lệ."));
        if (string.Equals(method, "Transfer", StringComparison.OrdinalIgnoreCase) &&
            _options.ForClinic(command.ClinicId) is { } channel)
            return _reconciliation.RecordManualAsync(channel, command.InvoiceId, command.Amount,
                command.Reference, command.Note, cancellationToken);

        return _tx.ExecuteAsync(async ct =>
        {
            var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct);
            if (invoice is null || invoice.ClinicId != command.ClinicId)
                return Result.Failure("invoice.not_found", $"Không tìm thấy hóa đơn '{command.InvoiceId}'.");

            var payment = new Payment(command.Amount, method, DateTimeOffset.UtcNow, command.Reference, command.Note);
            var result = invoice.RegisterPayment(payment);
            if (result.IsFailure) return result;

            await _invoices.ReplaceAsync(invoice, ct);
            return Result.Success();
        }, cancellationToken);
    }
}
