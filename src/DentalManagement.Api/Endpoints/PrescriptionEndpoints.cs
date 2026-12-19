using DentalManagement.Api.Extensions;
using DentalManagement.Api.Services;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Application.Prescriptions;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class PrescriptionEndpoints
{
    public static IEndpointRouteBuilder MapPrescriptionEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/patients/{patientId:guid}/prescriptions")
            .WithTags("Prescriptions")
            .RequireAuthorization(DefaultPermissions.Patients.Read, DefaultPermissions.Prescriptions.Read);
        group.RequireClinic();

        group.MapGet("/stock-issues", async (Guid patientId, ICurrentUser user,
            StockDocumentsService stock, CancellationToken ct) =>
            await stock.PatientMedicineIssuesAsync(user.ClinicId!.Value, patientId, ct) is { } issues
                ? Results.Ok(issues) : Results.NotFound());

        group.MapGet("", async (Guid patientId, int? page, int? pageSize, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
        {
            var paging = new PagedQuery(page ?? 1, pageSize ?? 20);
            if (paging.Page < 1 || paging.PageSize is < 1 or > 100 ||
                ((long)paging.Page - 1) * paging.PageSize > int.MaxValue)
                return Results.Problem(statusCode: 400, detail: "Số trang phải từ 1 và kích thước trang từ 1 đến 100.");

            var result = await service.ListAsync(user, patientId, paging, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        });

        group.MapGet("/{id:guid}", async (Guid patientId, Guid id, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
        {
            var result = await service.GetAsync(user, patientId, id, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        });

        group.MapPost("", async (Guid patientId, SavePrescriptionRequest request, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
        {
            var result = await service.CreateAsync(user, patientId, request, ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/patients/{patientId}/prescriptions/{result.Value}", new { id = result.Value })
                : ToProblem(result.Error!);
        });

        group.MapPut("/{id:guid}", async (Guid patientId, Guid id, SavePrescriptionRequest request, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
            ToResponse(await service.UpdateAsync(user, patientId, id, request, ct)));

        group.MapDelete("/{id:guid}", async (Guid patientId, Guid id, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
            ToResponse(await service.DeleteDraftAsync(user, patientId, id, ct)));

        group.MapPost("/{id:guid}/issue", async (Guid patientId, Guid id, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
            ToResponse(await service.IssueAsync(user, patientId, id, ct)))
            .RequireAuthorization(DefaultPermissions.Prescriptions.Create);

        group.MapPost("/{id:guid}/cancel", async (Guid patientId, Guid id, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
            ToResponse(await service.CancelAsync(user, patientId, id, ct)))
            .RequireAuthorization(DefaultPermissions.Prescriptions.Create);

        group.MapPost("/{id:guid}/post-stock", async (Guid patientId, Guid id, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
            ToResponse(await service.PostStockAsync(user, patientId, id, ct)));

        group.MapPost("/{id:guid}/dispense", async (Guid patientId, Guid id, ICurrentUser user,
            PrescriptionService service, CancellationToken ct) =>
            ToResponse(await service.DispenseAsync(user, patientId, id, ct)))
            .RequireAuthorization(DefaultPermissions.Prescriptions.Dispense);

        // All prescriptions list (across all patients)
        var all = endpoints.MapGroup("/api/v1/prescriptions").WithTags("Prescriptions")
            .RequireAuthorization(DefaultPermissions.Patients.Read, DefaultPermissions.Prescriptions.Read);
        all.RequireClinic();
        all.MapGet("", async (int? page, int? pageSize, Guid? patientId, Guid? doctorId, string? status,
            ICurrentUser user, PrescriptionService service, CancellationToken ct) =>
        {
            var paging = new PagedQuery(page ?? 1, pageSize ?? 20);
            if (paging.Page < 1 || paging.PageSize is < 1 or > 100 ||
                ((long)paging.Page - 1) * paging.PageSize > int.MaxValue)
                return Results.Problem(statusCode: 400, detail: "Số trang phải từ 1 và kích thước trang từ 1 đến 100.");

            var result = await service.ListAllAsync(user, patientId, doctorId, status, paging, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        });

        var medicines = endpoints.MapGroup("/api/v1/prescriptions/medicines").WithTags("Prescriptions")
            .RequireAuthorization(DefaultPermissions.Prescriptions.Read);
        medicines.RequireClinic();
        medicines.MapGet("", async (ICurrentUser user, PrescriptionService service, CancellationToken ct) =>
            Results.Ok(await service.ListMedicinesAsync(user.ClinicId!.Value, ct)));
        medicines.MapPost("", async (SaveMedicineRequest request, ICurrentUser user, PrescriptionService service, CancellationToken ct) =>
        {
            var result = await service.SaveMedicineAsync(user.ClinicId!.Value, null, request, ct);
            return result.IsSuccess ? Results.Created($"/api/v1/prescriptions/medicines/{result.Value!.Id}", result.Value) : ToProblem(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Inventory.Import);
        medicines.MapPut("/{id:guid}", async (Guid id, SaveMedicineRequest request, ICurrentUser user, PrescriptionService service, CancellationToken ct) =>
        {
            var result = await service.SaveMedicineAsync(user.ClinicId!.Value, id, request, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Inventory.Adjust);

        medicines.MapGet("/template", (MedicineExcelService excel) =>
            Results.File(excel.GetTemplate(), MedicineExcelService.XlsxContentType, MedicineExcelService.TemplateFileName))
            .RequireAuthorization(DefaultPermissions.Inventory.Import);

        medicines.MapGet("/export", async (ICurrentUser user, MedicineExcelService excel, CancellationToken ct) =>
        {
            var result = await excel.ExportAsync(user.ClinicId!.Value, ct);
            if (result.IsFailure) return ToProblem(result.Error!);
            var export = result.Value!;
            return Results.File(export.Content, MedicineExcelService.XlsxContentType, export.FileName);
        });

        medicines.MapPost("/import", async ([FromForm] IFormFile? file, ICurrentUser user, MedicineExcelService excel, CancellationToken ct) =>
        {
            if (file is null || file.Length == 0)
                return Results.Problem(statusCode: 400, title: "medicine.import_invalid_file", detail: "Vui lòng chọn tệp Excel.");
            if (file.Length > 5 * 1024 * 1024)
                return Results.Problem(statusCode: 400, title: "medicine.import_invalid_file", detail: "Tệp vượt quá dung lượng tối đa 5 MB.");
            if (!string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
                return Results.Problem(statusCode: 400, title: "medicine.import_invalid_file", detail: "Chỉ chấp nhận tệp định dạng .xlsx.");

            await using var stream = file.OpenReadStream();
            var result = await excel.ImportAsync(user.ClinicId!.Value, stream, ct);
            return result.IsSuccess
                ? Results.Ok(result.Value)
                : Results.Problem(statusCode: 400, title: result.Error!.Code, detail: result.Error.Message);
        })
        .RequireAuthorization(DefaultPermissions.Inventory.Import)
        .DisableAntiforgery();

        var catalog = endpoints.MapGroup("/api/v1/prescriptions/catalog").WithTags("Prescriptions")
            .RequireAuthorization(DefaultPermissions.Patients.Read, DefaultPermissions.Prescriptions.Read);
        catalog.RequireClinic();
        catalog.MapGet("", async (string? search, ICurrentUser user, PrescriptionService service, CancellationToken ct) =>
        {
            if (search?.Length > 200)
                return Results.Problem(statusCode: 400, detail: "Từ khóa tìm kiếm tối đa 200 ký tự.");
            return Results.Ok(await service.ListCatalogAsync(user.ClinicId!.Value, search, ct));
        });

        return endpoints;
    }

    private static IResult ToResponse(Result result) => result.IsSuccess ? Results.NoContent() : ToProblem(result.Error!);

    private static IResult ToProblem(Error error)
    {
        var status = error.Code switch
        {
            "prescription.forbidden" or "prescription.doctor_required" => 403,
            "prescription.invalid_state" or "prescription.inventory_item_unavailable" or "inventory.insufficient_stock" => 409,
            _ when error.Code.EndsWith("not_found", StringComparison.Ordinal) => 404,
            _ => 400
        };
        return Results.Problem(statusCode: status, title: error.Code, detail: error.Message);
    }
}
