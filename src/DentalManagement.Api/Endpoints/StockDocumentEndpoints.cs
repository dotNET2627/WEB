using DentalManagement.Api.Extensions;
using DentalManagement.Api.Services;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Inventory;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class StockDocumentEndpoints
{
    public static void MapStockDocumentEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var suppliers = endpoints.MapGroup("/api/v1/inventory/suppliers").WithTags("Inventory suppliers");
        suppliers.RequireClinic();
        suppliers.MapGet("", async (int? page, int? pageSize, string? search, bool? activeOnly, ICurrentUser actor,
            SupplierService service, CancellationToken ct) =>
        {
            if (!ValidPage(page, pageSize) || search?.Length > 200) return InvalidQuery();
            return Results.Ok(await service.ListAsync(actor.ClinicId!.Value, search, activeOnly == true,
                new PagedQuery(page ?? 1, pageSize ?? 20), ct));
        }).RequireAuthorization(DefaultPermissions.Inventory.Read);
        suppliers.MapPost("", async (SaveSupplierRequest request, ICurrentUser actor, SupplierService service, CancellationToken ct) =>
        {
            var result = await service.SaveAsync(actor.ClinicId!.Value, null, request, ct);
            return result.IsSuccess ? Results.Created($"/api/v1/inventory/suppliers/{result.Value!.Id}", result.Value)
                : ToProblem(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Inventory.Import);
        suppliers.MapGet("/{id:guid}", async (Guid id, ICurrentUser actor,
            DentalManagement.Application.Abstractions.Persistence.ISupplierRepository repository, CancellationToken ct) =>
                await repository.GetAsync(actor.ClinicId!.Value, id, ct) is { } supplier ? Results.Ok(supplier) : Results.NotFound())
            .RequireAuthorization(DefaultPermissions.Inventory.Read);
        suppliers.MapPut("/{id:guid}", async (Guid id, SaveSupplierRequest request, ICurrentUser actor,
            SupplierService service, CancellationToken ct) =>
        {
            var result = await service.SaveAsync(actor.ClinicId!.Value, id, request, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Inventory.Import);

        var documents = endpoints.MapGroup("/api/v1/inventory/documents").WithTags("Stock documents");
        documents.RequireClinic();
        documents.MapGet("/balances", async (DateOnly? from, DateOnly? to, ICurrentUser actor,
            DentalManagement.Application.Abstractions.Persistence.IStockDocumentRepository repository, CancellationToken ct) =>
        {
            if (from > to) return InvalidQuery();
            return Results.Ok(await repository.BalancesAsync(actor.ClinicId!.Value, from, to, ct));
        }).RequireAuthorization(DefaultPermissions.Inventory.Read);
        documents.MapGet("/batch-quantities", async (ICurrentUser actor,
            DentalManagement.Application.Abstractions.Persistence.IInventoryBatchRepository batches, CancellationToken ct) =>
            Results.Ok((await batches.ListByClinicAsync(actor.ClinicId!.Value, ct)).ToDictionary(b => b.Id, b => b.QuantityOnHand)))
            .RequireAuthorization(DefaultPermissions.Inventory.Read);
        documents.MapGet("/material-lots", async (bool? medicines, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            Results.Ok(await service.MaterialLotsAsync(actor.ClinicId!.Value, ct, medicines == true)))
            .RequireAuthorization(DefaultPermissions.Inventory.Read, DefaultPermissions.Inventory.Export);
        documents.MapGet("", async (int? page, int? pageSize, string? kind, Guid? patientId, ICurrentUser actor,
            StockDocumentsService service, CancellationToken ct) =>
        {
            StockDocumentKind? filter = null;
            if (!ValidPage(page, pageSize)) return InvalidQuery();
            if (!string.IsNullOrWhiteSpace(kind))
            {
                if (!Enum.TryParse<StockDocumentKind>(kind, true, out var parsed) || !Enum.IsDefined(parsed))
                    return InvalidQuery();
                filter = parsed;
            }
            if (patientId.HasValue)
            {
                if (!actor.HasPermission(DefaultPermissions.Patients.Read)) return Results.Forbid();
                if (filter != StockDocumentKind.Issue || patientId == Guid.Empty) return InvalidQuery();
            }
            return Results.Ok(await service.ListAsync(actor.ClinicId!.Value, filter, new(page ?? 1, pageSize ?? 20), ct, patientId));
        }).RequireAuthorization(DefaultPermissions.Inventory.Read);
        documents.MapGet("/{id:guid}", async (Guid id, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            await service.GetAsync(actor.ClinicId!.Value, id, ct) is { } doc ? Results.Ok(doc) : Results.NotFound())
            .RequireAuthorization(DefaultPermissions.Inventory.Read);

        documents.MapGet("/receipts/template", (StockDocumentExcelService excel) =>
            Results.File(excel.GetTemplate(StockDocumentExcelKind.Receipt), StockDocumentExcelService.XlsxContentType, "mau-phieu-nhap-kho.xlsx"))
            .RequireAuthorization(DefaultPermissions.Inventory.Import);

        documents.MapPost("/receipts/import", ([FromForm] IFormFile? file, ICurrentUser actor,
            StockDocumentExcelService excel, CancellationToken ct) =>
            ImportExcelAsync(file, actor, StockDocumentExcelKind.Receipt, excel, ct))
            .RequireAuthorization(DefaultPermissions.Inventory.Import)
            .DisableAntiforgery();

        documents.MapGet("/issues/template", (StockDocumentExcelService excel) =>
            Results.File(excel.GetTemplate(StockDocumentExcelKind.Issue), StockDocumentExcelService.XlsxContentType, "mau-phieu-xuat-kho.xlsx"))
            .RequireAuthorization(DefaultPermissions.Inventory.Export);

        documents.MapPost("/issues/import", ([FromForm] IFormFile? file, ICurrentUser actor,
            StockDocumentExcelService excel, CancellationToken ct) =>
            ImportExcelAsync(file, actor, StockDocumentExcelKind.Issue, excel, ct))
            .RequireAuthorization(DefaultPermissions.Inventory.Export)
            .DisableAntiforgery();

        documents.MapGet("/export", async (string? kind, DateOnly? from, DateOnly? to, ICurrentUser actor,
            StockDocumentExcelService excel, CancellationToken ct) =>
        {
            if (!Enum.TryParse<StockDocumentKind>(kind, true, out var parsed) ||
                parsed is not (StockDocumentKind.Receipt or StockDocumentKind.Issue) || from > to)
                return InvalidQuery();
            var result = await excel.ExportAsync(actor.ClinicId!.Value, parsed, from, to, ct);
            if (result.IsFailure) return ToProblem(result.Error!);
            var export = result.Value!;
            return Results.File(export.Content, StockDocumentExcelService.XlsxContentType, export.FileName);
        }).RequireAuthorization(DefaultPermissions.Inventory.Read);

        documents.MapPost("/receipts", async (StockReceiptRequest request, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            ToDocument(await service.PostReceiptAsync(actor.ClinicId!.Value, actor.UserId!.Value, request, ct), true))
            .RequireAuthorization(DefaultPermissions.Inventory.Import);
        documents.MapPut("/receipts/{id:guid}", async (Guid id, UpdateStockReceiptRequest request, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            ToDocument(await service.UpdateReceiptAsync(actor.ClinicId!.Value, actor.UserId!.Value, id, request, ct), false))
            .RequireAuthorization(DefaultPermissions.Inventory.Import);
        documents.MapPost("/receipts/{id:guid}/cancel", async (Guid id, TransferClosure request, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            ToDocument(await service.CancelReceiptAsync(actor.ClinicId!.Value, actor.UserId!.Value, id, request.Reason, ct), false))
            .RequireAuthorization(DefaultPermissions.Inventory.Import);
        documents.MapPost("/counts", async (StockCountRequest request, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            ToDocument(await service.PostCountAsync(actor.ClinicId!.Value, actor.UserId!.Value, request, ct), true))
            .RequireAuthorization(DefaultPermissions.Inventory.Adjust);
        documents.MapPost("/issues", async (StockIssueRequest request, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            ToDocument(await service.PostIssueAsync(actor.ClinicId!.Value, actor.UserId!.Value, request, ct), true))
            .RequireAuthorization(DefaultPermissions.Inventory.Export);
        documents.MapGet("/transfer-destinations", async (ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            Results.Ok(await service.ListDestinationsAsync(actor.ClinicId!.Value, ct)))
            .RequireAuthorization(DefaultPermissions.Inventory.Export);
        documents.MapPost("/transfers", async (StockTransferRequest request, ICurrentUser actor, StockDocumentsService service, CancellationToken ct) =>
            ToDocument(await service.ShipAsync(actor.ClinicId!.Value, actor.UserId!.Value, request, ct), true))
            .RequireAuthorization(DefaultPermissions.Inventory.Export);
        documents.MapPost("/{id:guid}/receive", async (Guid id, TransferClosure request, ICurrentUser actor,
            StockDocumentsService service, CancellationToken ct) =>
                ToDocument(await service.CloseTransferAsync(actor.ClinicId!.Value, actor.UserId!.Value, id, true, request.Reason, ct), false))
            .RequireAuthorization(DefaultPermissions.Inventory.Import);
        documents.MapPost("/{id:guid}/cancel", async (Guid id, TransferClosure request, ICurrentUser actor,
            StockDocumentsService service, CancellationToken ct) =>
                ToDocument(await service.CloseTransferAsync(actor.ClinicId!.Value, actor.UserId!.Value, id, false, request.Reason, ct), false))
            .RequireAuthorization(DefaultPermissions.Inventory.Export);
    }

    private static async Task<IResult> ImportExcelAsync(IFormFile? file, ICurrentUser actor,
        StockDocumentExcelKind kind, StockDocumentExcelService excel, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return Results.Problem(statusCode: 400, title: "inventory.import_invalid_file", detail: "Vui lòng chọn tệp Excel.");
        if (file.Length > 5 * 1024 * 1024)
            return Results.Problem(statusCode: 400, title: "inventory.import_invalid_file", detail: "Tệp vượt quá dung lượng tối đa 5 MB.");
        if (!string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            return Results.Problem(statusCode: 400, title: "inventory.import_invalid_file", detail: "Chỉ chấp nhận tệp định dạng .xlsx.");

        await using var stream = file.OpenReadStream();
        var result = await excel.ImportAsync(actor.ClinicId!.Value, actor.UserId!.Value, kind, stream, ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : Results.Problem(statusCode: 400, title: result.Error!.Code, detail: result.Error.Message);
    }

    private static IResult ToDocument(Result<StockDocument> result, bool created) =>
        result.IsFailure ? ToProblem(result.Error!) : created
            ? Results.Created($"/api/v1/inventory/documents/{result.Value!.Id}", result.Value)
            : Results.Ok(result.Value);

    private static IResult ToProblem(Error error)
    {
        var status = error.Code switch
        {
            "clinic.not_found" or "supplier.not_found" or "inventory.item_not_found" or "inventory.batch_not_found"
                or "inventory.document_not_found" => 404,
            "inventory.stale_count" or "inventory.insufficient_stock" or "inventory.invalid_state"
                or "inventory.destination_item_unavailable" or "inventory.return_conflict"
                or "inventory.duplicate_request" or "inventory.receipt_in_use" or "supplier.duplicate" => 409,
            _ => 400
        };
        return Results.Problem(statusCode: status, title: error.Code, detail: error.Message);
    }

    private static bool ValidPage(int? page, int? size) => page is null or >= 1 && size is null or >= 1 and <= 100 &&
        ((long)(page ?? 1) - 1) * (size ?? 20) <= int.MaxValue;
    private static IResult InvalidQuery() => Results.Problem(statusCode: 400, detail: "Tham số lọc hoặc phân trang không hợp lệ.");

    public sealed record TransferClosure(string? Reason);
}
