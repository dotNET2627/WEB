using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Invoices.Refunds;

public sealed record RecordRefundRequest(Guid RequestId, decimal Amount, string? Reason, string? Reference);

public sealed class RecordRefundService(IInvoiceRepository invoices, IAuditRepository audit, IClock clock, ITransactionRunner transactions)
{
    public Task<Result<Guid>> RecordAsync(Guid clinicId, Guid actor, Guid invoiceId, Guid paymentId,
        RecordRefundRequest request, string? ipAddress, CancellationToken ct) =>
        transactions.ExecuteAsync(async token =>
        {
            var invoice = await invoices.GetByIdAsync(invoiceId, token);
            if (invoice is null || invoice.ClinicId != clinicId)
                return Result<Guid>.Failure("invoice.not_found", "Không tìm thấy hóa đơn tại chi nhánh.");

            var retry = invoice.Payments.Any(payment => payment.Id == request.RequestId);
            var before = invoice.PaidAmount;
            var result = invoice.RecordRefund(request.RequestId, paymentId, request.Amount,
                request.Reason ?? "", request.Reference, actor, clock.UtcNow);
            if (result.IsFailure)
                return Result<Guid>.Failure(result.Error!.Code, result.Error.Message);

            if (!retry)
            {
                var refund = result.Value!;
                await invoices.ReplaceAsync(invoice, token);
                await audit.AppendAsync(new(Guid.NewGuid(), refund.PaidAt, actor, ipAddress,
                    "invoice.refund", "invoice", invoice.Id, refund.Note,
                    JsonSerializer.Serialize(new { paidAmount = before }),
                    JsonSerializer.Serialize(new
                    {
                        paidAmount = invoice.PaidAmount, refundId = refund.Id, paymentId, amount = request.Amount,
                        method = refund.Method, clinicId
                    })), token);
            }
            return Result<Guid>.Success(request.RequestId);
        }, ct);
}
