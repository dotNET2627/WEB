using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Services;
using Microsoft.AspNetCore.Mvc;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.CancelInvoice;
using DentalManagement.Application.Invoices;
using DentalManagement.Application.Invoices.CreateInvoice;
using DentalManagement.Application.Invoices.GetInvoice;
using DentalManagement.Application.Invoices.ListInvoices;
using DentalManagement.Application.Invoices.RecordPayment;
using DentalManagement.Application.Invoices.Refunds;
using DentalManagement.Application.Invoices.UpdateInvoiceDiscount;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;

namespace DentalManagement.Api.Endpoints;

public static class InvoiceEndpoints
{
    public static IEndpointRouteBuilder MapInvoiceEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/invoices").WithTags("Invoices");
        group.RequireClinic();

        var finance = group.MapGroup("/patient/{patientId:guid}/finance")
            .RequireAuthorization(DefaultPermissions.Patients.Read, DefaultPermissions.Invoices.Read);
        finance.MapGet("/", async (Guid patientId, ICurrentUser user, PatientFinance service, CancellationToken ct) =>
        {
            var view = await service.Read(user.ClinicId!.Value, patientId, ct);
            return view == null ? Results.NotFound() : Results.Ok(view);
        });
        finance.MapPost("/apply", async (Guid patientId, ApplyPatientPayments request, ICurrentUser user,
            PatientFinance service, CancellationToken ct) =>
        {
            if (user.UserId is not { } actor) return Results.Unauthorized();
            var result = await service.ApplyPayments(user.ClinicId!.Value, patientId, actor,
                user.HasPermission(DefaultPermissions.Invoices.Create), request, ct);
            return result.IsSuccess ? Results.NoContent() : MapError(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Invoices.Pay);
        finance.MapPost("/receipts", async (Guid patientId, CollectReceipt request, ICurrentUser user,
            PatientFinance service, CancellationToken ct) =>
        {
            if (user.UserId is not { } actor) return Results.Unauthorized();
            var result = await service.Collect(user.ClinicId!.Value, patientId, actor,
                user.HasPermission(DefaultPermissions.Invoices.Create), request, ct);
            return result.IsSuccess ? Results.Ok(new { id = request.RequestId }) : MapError(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Invoices.Pay);
        finance.MapPut("/receipts/{receiptId:guid}", async (Guid patientId, Guid receiptId, string version,
            EditReceipt request, ICurrentUser user, PatientFinance service, CancellationToken ct) =>
        {
            if (user.UserId is not { } actor) return Results.Unauthorized();
            var result = await service.ChangeReceipt(user.ClinicId!.Value, patientId, actor, receiptId, version, request, ct,
                user.HasPermission(DefaultPermissions.Invoices.Create));
            return result.IsSuccess ? Results.NoContent() : MapError(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Invoices.Pay, DefaultPermissions.Invoices.Refund);
        finance.MapDelete("/receipts/{receiptId:guid}", async (Guid patientId, Guid receiptId, string version,
            ICurrentUser user, PatientFinance service, CancellationToken ct) =>
        {
            if (user.UserId is not { } actor) return Results.Unauthorized();
            var result = await service.ChangeReceipt(user.ClinicId!.Value, patientId, actor, receiptId, version, null, ct);
            return result.IsSuccess ? Results.NoContent() : MapError(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Invoices.Pay, DefaultPermissions.Invoices.Refund);
        finance.MapGet("/receipts/{receiptId:guid}/image", async (Guid patientId, Guid receiptId, ICurrentUser user,
            PatientFinance service, CancellationToken ct) =>
        {
            var image = await service.Image(user.ClinicId!.Value, patientId, receiptId, ct);
            return image == null ? Results.NotFound() : Results.Stream(image, "image/jpeg");
        });

        // POST / — tạo hóa đơn
        group.MapPost("/", async (
            CreateInvoiceRequest req,
            [FromServices] ICurrentUser user,
            ICommandHandler<CreateInvoiceCommand, Result<Guid>> handler,
            CancellationToken ct) =>
        {
            if (req.Lines is not { Count: > 0 } || req.Lines.Any(line => line is null ||
                string.IsNullOrWhiteSpace(line.Description) || line.Quantity <= 0 || line.UnitPrice < 0))
                return Results.Problem(statusCode: 400, detail: "Mỗi dòng hóa đơn cần có mô tả, số lượng dương và đơn giá hợp lệ.");

            var command = new CreateInvoiceCommand(
                req.PatientId, user.ClinicId!.Value, req.AppointmentId,
                req.Notes, req.DiscountAmount, req.DiscountPercent,
                req.Lines.Select(l => new InvoiceLineRequest(
                    l.Description, l.Quantity, l.UnitPrice, l.ServiceId, l.ToothNumber, l.DoctorId)).ToList(),
                req.PromoCode);

            var result = await handler.Handle(command, ct);
            if (result.IsFailure)
                return MapError(result.Error!);

            return Results.Created($"/api/v1/invoices/{result.Value}", new { id = result.Value });
        })
        .WithName("CreateInvoice")
        .RequireAuthorization(DefaultPermissions.Invoices.Create);

        // GET /{id} — chi tiết hóa đơn
        group.MapGet("/{id:guid}", async (
            Guid id,
            [FromServices] ICurrentUser user,
            IQueryHandler<GetInvoiceQuery, Result<InvoiceDto>> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(new GetInvoiceQuery(user.ClinicId!.Value, id), ct);
            return result.IsSuccess
                ? Results.Ok(result.Value)
                : Results.Problem(statusCode: 404, title: "Không tìm thấy hóa đơn", detail: result.Error!.Message);
        })
        .WithName("GetInvoice")
        .RequireAuthorization(DefaultPermissions.Invoices.Read);

        // GET / — danh sách hóa đơn
        group.MapGet("/", async (
            Guid? patientId,
            DateTimeOffset? from,
            DateTimeOffset? to,
            [FromServices] ICurrentUser user,
            IQueryHandler<ListInvoicesQuery, Result<IReadOnlyList<InvoiceSummaryDto>>> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(new ListInvoicesQuery(user.ClinicId!.Value, from, to, patientId), ct);
            return result.IsSuccess
                ? Results.Ok(result.Value)
                : Results.Problem(statusCode: 500, detail: result.Error!.Message);
        })
        .WithName("ListInvoices")
        .RequireAuthorization(DefaultPermissions.Invoices.Read);

        // GET /{id}/vietqr — lấy mã VietQR chuẩn NAPAS thanh toán
        group.MapGet("/{id:guid}/vietqr", async (
            Guid id,
            decimal? amount,
            [FromServices] ICurrentUser user,
            IQueryHandler<DentalManagement.Application.Invoices.VietQr.GetInvoiceVietQrQuery, Result<DentalManagement.Application.Invoices.VietQr.InvoiceVietQrDto>> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(new DentalManagement.Application.Invoices.VietQr.GetInvoiceVietQrQuery(user.ClinicId!.Value, id, amount), ct);
            return result.IsSuccess
                ? Results.Ok(result.Value)
                : MapError(result.Error!);
        })
        .WithName("GetInvoiceVietQr")
        .RequireAuthorization(DefaultPermissions.Invoices.Read);

        // POST /{id}/payments — ghi nhận thanh toán (hỗ trợ thanh toán từng phần)
        group.MapPost("/{id:guid}/payments", async (
            Guid id,
            RecordPaymentRequest req,
            [FromServices] ICurrentUser user,
            ICommandHandler<RecordPaymentCommand, Result> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(new RecordPaymentCommand(user.ClinicId!.Value, id, req.Amount, req.Method, req.Reference, req.Note), ct);
            return result.IsSuccess
                ? Results.NoContent()
                : MapError(result.Error!);
        })
        .WithName("RecordPayment")
        .RequireAuthorization(DefaultPermissions.Invoices.Pay);

        group.MapPost("/{id:guid}/payments/{paymentId:guid}/refund", async (
            Guid id, Guid paymentId, RecordRefundRequest request, ICurrentUser user, RecordRefundService service,
            HttpContext context, CancellationToken ct) =>
        {
            if (user.UserId is not { } actor) return Results.Unauthorized();
            var result = await service.RecordAsync(user.ClinicId!.Value, actor, id, paymentId, request,
                context.Connection.RemoteIpAddress?.ToString(), ct);
            return result.IsSuccess ? Results.Ok(new { id = result.Value }) : MapError(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Invoices.Refund);

        // PATCH /{id}/discount — áp dụng / đổi / gỡ giảm giá trên hóa đơn chưa thanh toán
        group.MapPatch("/{id:guid}/discount", async (
            Guid id,
            UpdateInvoiceDiscountRequest req,
            [FromServices] ICurrentUser user,
            ICommandHandler<UpdateInvoiceDiscountCommand, Result> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(
                new UpdateInvoiceDiscountCommand(user.ClinicId!.Value, id, req.DiscountAmount, req.DiscountPercent, req.PromoCode),
                ct);
            return result.IsSuccess
                ? Results.NoContent()
                : MapError(result.Error!);
        })
        .WithName("UpdateInvoiceDiscount")
        .RequireAuthorization(DefaultPermissions.Invoices.Pay);

        // PATCH /{id}/cancel — hủy hóa đơn
        group.MapPatch("/{id:guid}/cancel", async (
            Guid id,
            [FromServices] ICurrentUser user,
            ICommandHandler<CancelInvoiceCommand, Result> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(new CancelInvoiceCommand(user.ClinicId!.Value, id), ct);
            return result.IsSuccess
                ? Results.NoContent()
                : MapError(result.Error!);
        })
        .WithName("CancelInvoice")
        .RequireAuthorization(DefaultPermissions.Invoices.Create);

        return endpoints;
    }

    private static IResult MapError(Error error) => error.Code switch
    {
        "invoice.stale" or "invoice.locked" => Results.Problem(statusCode: 409, title: error.Code, detail: error.Message),
        "invoice.not_found"   => Results.Problem(statusCode: 404, title: "Không tìm thấy", detail: error.Message),
        "invoice.payment_not_found" => Results.Problem(statusCode: 404, title: error.Code, detail: error.Message),
        "invoice.refund_request_conflict" or "invoice.refund_exceeds_payment" or "invoice.refund_reference_conflict" =>
            Results.Problem(statusCode: 409, title: error.Code, detail: error.Message),
        "transfer.reference_conflict" =>
            Results.Problem(statusCode: 409, title: error.Code, detail: error.Message),
        "invoice.paid"        => Results.Problem(statusCode: 422, title: "Hóa đơn đã thanh toán", detail: error.Message),
        "invoice.cancelled"   => Results.Problem(statusCode: 422, title: "Hóa đơn đã hủy", detail: error.Message),
        "invoice.already_has_payments" => Results.Problem(statusCode: 422, title: "Không thể sửa chiết khấu", detail: error.Message),
        "promo.not_found"     => Results.Problem(statusCode: 404, title: "Không tìm thấy mã khuyến mãi", detail: error.Message),
        "promo.usage_exceeded" or "promo.patient_usage_exceeded" =>
            Results.Problem(statusCode: 409, title: "Hết lượt sử dụng mã", detail: error.Message),
        "invoice.overpayment" => Results.Problem(statusCode: 422, title: "Thanh toán vượt mức", detail: error.Message),
        "invoice.insufficient_credit" => Results.Problem(statusCode: 422, title: "Chưa đủ tiền thanh toán", detail: error.Message),
        "invoice.no_balance" => Results.Problem(statusCode: 422, detail: error.Message),
        "invoice.invalid_doctor" => Results.Problem(statusCode: 422, title: "Bác sĩ không hợp lệ", detail: error.Message),
        "vietqr.not_configured" => Results.Problem(statusCode: 503, detail: error.Message),
        "patient.not_found" => Results.Problem(statusCode: 404, detail: error.Message),
        "appointment.not_found" => Results.Problem(statusCode: 404, detail: error.Message),
        _                     => Results.Problem(statusCode: 400, detail: error.Message)
    };
}

// ── Request records ────────────────────────────────────────────────────────
public sealed record CreateInvoiceRequest(
    Guid PatientId,
    Guid? AppointmentId,
    string? Notes,
    decimal DiscountAmount,
    decimal DiscountPercent,
    IReadOnlyList<CreateInvoiceLineRequest> Lines,
    string? PromoCode = null);

public sealed record CreateInvoiceLineRequest(
    string Description,
    int Quantity,
    decimal UnitPrice,
    Guid? ServiceId,
    string? ToothNumber,
    Guid? DoctorId = null);

public sealed record UpdateInvoiceDiscountRequest(
    decimal DiscountAmount = 0m,
    decimal DiscountPercent = 0m,
    string? PromoCode = null);

public sealed record RecordPaymentRequest(
    decimal Amount,
    string Method,
    string? Reference,
    string? Note = null);
