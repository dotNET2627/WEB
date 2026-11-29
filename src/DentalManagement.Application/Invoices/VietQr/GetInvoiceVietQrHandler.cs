using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Invoices.VietQr;

public sealed class GetInvoiceVietQrHandler
    : IQueryHandler<GetInvoiceVietQrQuery, Result<InvoiceVietQrDto>>
{
    private readonly IInvoiceRepository _invoices;
    private readonly IPatientRepository _patients;
    private readonly VietQrOptions _options;
    private readonly TransferReconciliationOptions _reconciliation;

    public GetInvoiceVietQrHandler(
        IInvoiceRepository invoices,
        IPatientRepository patients,
        VietQrOptions options,
        TransferReconciliationOptions reconciliation)
    {
        _invoices = invoices;
        _patients = patients;
        _options = options;
        _reconciliation = reconciliation;
    }

    public async Task<Result<InvoiceVietQrDto>> Handle(GetInvoiceVietQrQuery query, CancellationToken cancellationToken)
    {
        var invoice = await _invoices.GetByIdAsync(query.InvoiceId, cancellationToken);
        if (invoice is null || invoice.ClinicId != query.ClinicId)
            return Result<InvoiceVietQrDto>.Failure("invoice.not_found", $"Không tìm thấy hóa đơn '{query.InvoiceId}'.");

        var channel = _reconciliation.ForClinic(query.ClinicId);
        var bankBin = channel?.BankBin ?? _options.DefaultBankBin;
        var accountNumber = channel?.AccountNumber ?? _options.DefaultAccountNumber;
        if (string.IsNullOrWhiteSpace(bankBin) || string.IsNullOrWhiteSpace(accountNumber))
            return Result<InvoiceVietQrDto>.Failure("vietqr.not_configured", "Chưa cấu hình tài khoản nhận chuyển khoản.");

        if (invoice.Status == InvoiceStatus.Cancelled || invoice.OutstandingAmount <= 0)
            return Result<InvoiceVietQrDto>.Failure("invoice.no_balance", "Hóa đơn không còn số tiền cần thanh toán.");

        var patient = await _patients.GetByIdAsync(invoice.ClinicId, invoice.PatientId, cancellationToken);
        var patientName = patient?.FullName ?? "Bệnh nhân";

        // Amount to pay: use specified amount or default to remaining outstanding balance
        decimal amount = query.Amount.HasValue && query.Amount.Value > 0
            ? Math.Min(query.Amount.Value, invoice.OutstandingAmount)
            : invoice.OutstandingAmount;

        var bankName = channel?.BankName ?? _options.DefaultBankName;
        var accountName = channel?.AccountName ?? _options.DefaultAccountName;
        var template = string.IsNullOrWhiteSpace(_options.Template) ? "compact2" : _options.Template;

        if (amount > long.MaxValue || (channel is not null && (amount < 1 || decimal.Truncate(amount) != amount)))
            return Result<InvoiceVietQrDto>.Failure("vietqr.invalid_amount", "VietQR yêu cầu số tiền thanh toán theo đơn vị đồng.");
        var description = channel is null ? $"TT {invoice.InvoiceNumber}" : TransferMemo.ForInvoice(invoice.Id);

        var payload = VietQrHelper.GenerateEmvcoPayload(bankBin, accountNumber, amount, description);
        var qrImageUrl = VietQrHelper.GenerateQuickLinkUrl(bankBin, accountNumber, amount, description, accountName, template);

        var dto = new InvoiceVietQrDto(
            invoice.Id,
            invoice.InvoiceNumber,
            patientName,
            amount,
            bankBin,
            bankName,
            accountNumber,
            accountName,
            description,
            qrImageUrl,
            payload,
            channel is not null);

        return Result<InvoiceVietQrDto>.Success(dto);
    }
}
