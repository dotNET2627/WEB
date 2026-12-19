using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Promotions;

namespace DentalManagement.Application.Invoices.UpdateInvoiceDiscount;

public sealed class UpdateInvoiceDiscountHandler
    : ICommandHandler<UpdateInvoiceDiscountCommand, Result>
{
    private readonly IInvoiceRepository _invoices;
    private readonly IDiscountPromoRepository _promotions;
    private readonly IServiceRepository _services;
    private readonly ITransactionRunner _tx;
    private readonly IClock _clock;

    public UpdateInvoiceDiscountHandler(
        IInvoiceRepository invoices,
        IDiscountPromoRepository promotions,
        IServiceRepository services,
        ITransactionRunner tx,
        IClock clock)
    {
        _invoices = invoices;
        _promotions = promotions;
        _services = services;
        _tx = tx;
        _clock = clock;
    }

    public Task<Result> Handle(UpdateInvoiceDiscountCommand command, CancellationToken cancellationToken)
    {
        var promoCode = command.PromoCode?.Trim();
        if (!string.IsNullOrEmpty(promoCode) && (command.DiscountAmount != 0 || command.DiscountPercent != 0))
            return Task.FromResult(Result.Failure("invoice.invalid_discount", "Chọn mã khuyến mãi hoặc chiết khấu thủ công."));

        return _tx.ExecuteAsync(async ct =>
        {
            var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct);
            if (invoice is null || invoice.ClinicId != command.ClinicId)
                return Result.Failure("invoice.not_found", $"Không tìm thấy hóa đơn '{command.InvoiceId}'.");

            if (invoice.Status == InvoiceStatus.Cancelled)
                return Result.Failure("invoice.cancelled", "Hóa đơn đã hủy không thể chỉnh sửa.");
            if (invoice.Status != InvoiceStatus.Unpaid)
                return Result.Failure("invoice.already_has_payments", "Chỉ được thay đổi chiết khấu khi hóa đơn chưa thanh toán.");

            if (!string.IsNullOrEmpty(promoCode))
            {
                var result = await ApplyPromotionAsync(invoice, promoCode, ct);
                if (result.IsFailure) return result;
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(invoice.AppliedPromoCode))
                    await _promotions.ReleaseAsync("Invoice", invoice.Id, ct);

                var result = command.DiscountAmount == 0 && command.DiscountPercent == 0
                    ? invoice.ClearDiscount()
                    : invoice.SetDiscount(command.DiscountAmount, command.DiscountPercent);
                if (result.IsFailure) return result;
            }

            await _invoices.ReplaceAsync(invoice, ct);
            return Result.Success();
        }, cancellationToken);
    }

    private async Task<Result> ApplyPromotionAsync(Invoice invoice, string code, CancellationToken ct)
    {
        var promo = await _promotions.GetByCodeAsync(code, ct);
        if (promo is null)
            return Result.Failure("promo.not_found", "Không tìm thấy mã khuyến mãi.");

        var serviceIds = invoice.Lines
            .Where(line => line.ServiceId.HasValue)
            .Select(line => line.ServiceId!.Value)
            .ToHashSet();

        var categoriesByService = promo.Scope == DiscountScope.SpecificCategories
            ? (await _services.GetAllActiveAsync(ct))
                .Where(service => serviceIds.Contains(service.Id) && service.CategoryId.HasValue)
                .ToDictionary(service => service.Id, service => service.CategoryId!.Value)
            : new Dictionary<Guid, Guid>();

        var alreadyRedeemed = await _promotions.HasRedemptionAsync(promo.Id, "Invoice", invoice.Id, ct);
        int? patientUsedCount = promo.PerPatientUsageLimit.HasValue
            ? await _promotions.GetPatientUsageCountAsync(promo.Id, invoice.PatientId, ct)
            : null;

        var allowed = promo.CanApply(
            invoice.SubTotal,
            serviceIds,
            categoriesByService.Values,
            _clock.UtcNow,
            ignoreUsageLimit: alreadyRedeemed,
            patientUsedCount: patientUsedCount);
        if (allowed.IsFailure) return allowed;

        var eligibleAmount = promo.Scope switch
        {
            DiscountScope.SpecificServices => invoice.Lines
                .Where(line => line.ServiceId is { } id && promo.ApplicableServiceIds.Contains(id))
                .Sum(line => line.Amount),
            DiscountScope.SpecificCategories => invoice.Lines
                .Where(line => line.ServiceId is { } id && categoriesByService.TryGetValue(id, out var categoryId)
                    && promo.ApplicableCategoryIds.Contains(categoryId))
                .Sum(line => line.Amount),
            _ => invoice.SubTotal
        };

        var amount = Math.Min(eligibleAmount, promo.CalculateDiscount(eligibleAmount));
        if (amount <= 0)
            return Result.Failure("promo.no_discount", "Hóa đơn không có số tiền được giảm theo mã này.");

        var applied = invoice.ApplyPromotion(promo.Code, amount);
        if (applied.IsFailure) return applied;

        var redeemed = await _promotions.RedeemAsync(promo, "Invoice", invoice.Id, amount, ct, invoice.PatientId);
        if (!redeemed)
            return Result.Failure("promo.usage_exceeded", "Mã khuyến mãi đã hết lượt sử dụng.");

        return Result.Success();
    }
}
