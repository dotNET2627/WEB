using DentalManagement.Application.Common;
using DentalManagement.Domain.Billing;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IBankTransferReceiptRepository
{
    Task<BankTransferReceipt?> GetAsync(string id, CancellationToken ct);
    Task<bool> PaymentIsLinkedAsync(Guid paymentId, CancellationToken ct);
    Task<IReadOnlySet<Guid>> ConfirmedPaymentsAsync(Guid invoiceId, CancellationToken ct);
    Task AddAsync(BankTransferReceipt receipt, CancellationToken ct);
    Task ReplaceAsync(BankTransferReceipt receipt, CancellationToken ct);
    Task<PagedResult<BankTransferReceipt>> ListAsync(Guid clinicId, string? status, PagedQuery paging, CancellationToken ct);
}
