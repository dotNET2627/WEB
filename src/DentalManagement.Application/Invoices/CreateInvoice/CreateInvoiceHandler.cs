using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Promotions;

namespace DentalManagement.Application.Invoices.CreateInvoice;

public sealed class CreateInvoiceHandler
    : ICommandHandler<CreateInvoiceCommand, Result<Guid>>
{
    private readonly IInvoiceRepository _invoices;
    private readonly IPatientRepository _patients;
    private readonly IAppointmentRepository _appointments;
    private readonly IDiscountPromoRepository _promotions;
    private readonly IServiceRepository _services;
    private readonly IDoctorRepository _doctors;
    private readonly ITransactionRunner _tx;
    private readonly IClock _clock;

    public CreateInvoiceHandler(IInvoiceRepository invoices, IPatientRepository patients, IAppointmentRepository appointments,
        IDiscountPromoRepository promotions, IServiceRepository services, IDoctorRepository doctors, ITransactionRunner tx,
        IClock clock)
    {
        _invoices = invoices;
        _patients = patients;
        _appointments = appointments;
        _promotions = promotions;
        _services = services;
        _doctors = doctors;
        _tx = tx;
        _clock = clock;
    }

    public async Task<Result<Guid>> Handle(CreateInvoiceCommand command, CancellationToken cancellationToken)
    {
        if (command.Lines.Count == 0)
            return Result<Guid>.Failure("invoice.no_lines", "Hóa đơn phải có ít nhất một dòng dịch vụ.");

        if (await _patients.GetByIdAsync(command.ClinicId, command.PatientId, cancellationToken) is null)
            return Result<Guid>.Failure("patient.not_found", "Không tìm thấy bệnh nhân trong phòng khám.");

        if (command.AppointmentId is { } appointmentId)
        {
            var appointment = await _appointments.GetByIdAsync(appointmentId, cancellationToken);
            if (appointment is null || appointment.ClinicId != command.ClinicId || appointment.PatientId != command.PatientId)
                return Result<Guid>.Failure("appointment.not_found", "Không tìm thấy lịch hẹn của bệnh nhân trong phòng khám.");
        }

        // Validate DoctorId on invoice lines when provided (must exist and belong to the current clinic)
        var requestedDoctorIds = command.Lines
            .Select(l => l.DoctorId)
            .OfType<Guid>()
            .Distinct()
            .ToArray();
        if (requestedDoctorIds.Length > 0)
        {
            if (requestedDoctorIds.Any(id => id == Guid.Empty))
                return Result<Guid>.Failure("invoice.invalid_doctor", "Mã bác sĩ không hợp lệ.");

            var doctors = await _doctors.GetByIdsAsync(requestedDoctorIds, cancellationToken);
            var validClinicDoctorIds = doctors
                .Where(d => d.IsAssignedTo(command.ClinicId))
                .Select(d => d.Id)
                .ToHashSet();

            if (requestedDoctorIds.Any(id => !validClinicDoctorIds.Contains(id)))
                return Result<Guid>.Failure("invoice.invalid_doctor", "Bác sĩ không tồn tại hoặc không thuộc chi nhánh hiện tại.");
        }

        var promoCode = command.PromoCode?.Trim();
        if (!string.IsNullOrEmpty(promoCode) && (command.DiscountAmount != 0 || command.DiscountPercent != 0))
            return Result<Guid>.Failure("invoice.invalid_discount", "Chọn mã khuyến mãi hoặc chiết khấu thủ công.");

        return await _tx.ExecuteAsync(async ct =>
        {
            var invoiceNumber = await _invoices.GenerateNextInvoiceNumberAsync(command.ClinicId, ct);
            var invoice = new Invoice(Guid.NewGuid(), command.PatientId, command.ClinicId, invoiceNumber,
                command.AppointmentId, command.Notes);
            foreach (var line in command.Lines)
            {
                var added = invoice.AddLine(new InvoiceLine(
                    line.Description, line.Quantity, line.UnitPrice, line.ServiceId, line.ToothNumber, DoctorId: line.DoctorId));
                if (added.IsFailure) return Result<Guid>.Failure(added.Error!.Code, added.Error.Message);
            }

            var discount = !string.IsNullOrEmpty(promoCode)
                ? await ApplyPromotionAsync(invoice, promoCode, ct)
                : invoice.SetDiscount(command.DiscountAmount, command.DiscountPercent);
            if (discount.IsFailure)
                return Result<Guid>.Failure(discount.Error!.Code, discount.Error.Message);

            await _invoices.AddAsync(invoice, ct);
            return Result<Guid>.Success(invoice.Id);
        }, cancellationToken);
    }

    private async Task<Result> ApplyPromotionAsync(Invoice invoice, string code, CancellationToken ct)
    {
        var promo = await _promotions.GetByCodeAsync(code, ct);
        if (promo is null)
            return Result.Failure("promo.not_found", "Không tìm thấy mã khuyến mãi.");

        var serviceIds = invoice.Lines.Where(line => line.ServiceId.HasValue)
            .Select(line => line.ServiceId!.Value).ToHashSet();
        var categoriesByService = promo.Scope == DiscountScope.SpecificCategories
            ? (await _services.GetAllActiveAsync(ct)).Where(service => serviceIds.Contains(service.Id) && service.CategoryId.HasValue)
                .ToDictionary(service => service.Id, service => service.CategoryId!.Value)
            : new Dictionary<Guid, Guid>();
        int? patientUsedCount = promo.PerPatientUsageLimit.HasValue
            ? await _promotions.GetPatientUsageCountAsync(promo.Id, invoice.PatientId, ct)
            : null;
        var allowed = promo.CanApply(
            invoice.SubTotal,
            serviceIds,
            categoriesByService.Values,
            _clock.UtcNow,
            ignoreUsageLimit: false,
            patientUsedCount: patientUsedCount);
        if (allowed.IsFailure) return allowed;

        var eligibleAmount = promo.Scope switch
        {
            DiscountScope.SpecificServices => invoice.Lines
                .Where(line => line.ServiceId is { } id && promo.ApplicableServiceIds.Contains(id)).Sum(line => line.Amount),
            DiscountScope.SpecificCategories => invoice.Lines
                .Where(line => line.ServiceId is { } id && categoriesByService.TryGetValue(id, out var categoryId)
                    && promo.ApplicableCategoryIds.Contains(categoryId)).Sum(line => line.Amount),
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
