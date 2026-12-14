using DentalManagement.Domain.Billing;

namespace DentalManagement.Application.Abstractions.Persistence;

// Money received independently of invoices, including the unapplied part of a split receipt.
public sealed record UnallocatedReceipt(Guid Id, Guid ClinicId, Guid PatientId, Guid Revision, Payment Payment);

public interface IInvoiceRepository
{
    Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct);
    Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct);
    Task<Invoice?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct);
    Task<IReadOnlyList<Invoice>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, Guid? patientId, CancellationToken cancellationToken);
    Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken cancellationToken);
    Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken cancellationToken);
    Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken cancellationToken);
    Task AddAsync(Invoice invoice, CancellationToken cancellationToken);
    Task ReplaceAsync(Invoice invoice, CancellationToken cancellationToken);
}
