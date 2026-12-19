using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Items.CreateInventoryItem;
using DentalManagement.Application.Inventory.Items.ListInventoryItems;
using DentalManagement.Domain.Common;
using FluentValidation;

namespace DentalManagement.Api.Services;

public sealed record InventoryImportResult(
    int TotalRows,
    int Imported,
    int Skipped,
    IReadOnlyList<InventoryImportIssue> Errors);

public sealed class InventoryExcelService(
    IClinicRepository clinics,
    IInventoryItemRepository items,
    ICommandHandler<CreateInventoryItemCommand, Result<Guid>> createHandler,
    IValidator<CreateInventoryItemCommand> validator,
    IQueryHandler<ListInventoryItemsQuery, Result<IReadOnlyList<InventoryItemDto>>> listHandler,
    IClock clock)
{
    public const string XlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string TemplateFileName = "mau-danh-sach-vat-tu-nha-khoa.xlsx";

    public byte[] GetTemplate() => InventoryExcelWorkbook.BuildTemplate();

    public async Task<Result<(byte[] Content, string FileName)>> ExportAsync(Guid clinicId, CancellationToken ct)
    {
        var clinic = await clinics.GetByIdAsync(clinicId, ct);
        if (clinic is null)
        {
            return Result<(byte[] Content, string FileName)>.Failure("clinic.not_found", "Không tìm thấy chi nhánh.");
        }

        var listResult = await listHandler.Handle(new ListInventoryItemsQuery(clinicId), ct);
        if (listResult.IsFailure)
        {
            return Result<(byte[] Content, string FileName)>.Failure(listResult.Error!.Code, listResult.Error.Message);
        }

        var localNow = clock.UtcNow.ToOffset(AppointmentSchedule.ClinicOffset);
        var content = InventoryExcelWorkbook.BuildExport(clinic.Name, listResult.Value ?? [], localNow);
        return Result<(byte[] Content, string FileName)>.Success(
            (content, $"danh-sach-vat-tu-{localNow:yyyyMMdd}.xlsx"));
    }

    public async Task<Result<InventoryImportResult>> ImportAsync(Guid clinicId, Stream xlsx, CancellationToken ct)
    {
        if (xlsx is null)
        {
            return Result<InventoryImportResult>.Failure("inventory.import_invalid_file", "Vui lòng chọn tệp Excel.");
        }

        if (xlsx.CanSeek && xlsx.Length == 0)
        {
            return Result<InventoryImportResult>.Failure("inventory.import_invalid_file", "Tệp không có dữ liệu.");
        }

        InventoryImportParseResult parsed;
        try
        {
            parsed = InventoryExcelWorkbook.ParseImport(xlsx);
        }
        catch (InvalidDataException ex)
        {
            return Result<InventoryImportResult>.Failure("inventory.import_invalid_file", ex.Message);
        }

        if (parsed.Rows.Count == 0 && parsed.Issues.Count == 0)
        {
            return Result<InventoryImportResult>.Failure("inventory.import_invalid_file", "Tệp không có dòng dữ liệu.");
        }

        var issues = new List<InventoryImportIssue>(parsed.Issues);
        var seenCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var imported = 0;

        foreach (var row in parsed.Rows)
        {
            var code = row.Code.Trim().ToUpperInvariant();
            var codeOrNull = code.Length == 0 ? null : code;

            if (code.Length > 0 && !seenCodes.Add(code))
            {
                issues.Add(new InventoryImportIssue(row.RowNumber, codeOrNull, $"Mã vật tư '{code}' bị trùng trong tệp."));
                continue;
            }

            var command = new CreateInventoryItemCommand(
                clinicId,
                code,
                row.Name,
                row.Category,
                row.Unit,
                row.MinimumStock,
                row.Description,
                row.Company);

            var validation = await validator.ValidateAsync(command, ct);
            var rowErrors = validation.Errors.Select(e => e.ErrorMessage).ToList();
            if (string.IsNullOrWhiteSpace(row.Category))
            {
                rowErrors.Add("Phân loại là bắt buộc.");
            }
            else if (row.Category.Length > 100)
            {
                rowErrors.Add("Phân loại không được vượt quá 100 ký tự.");
            }

            if (row.Description is { Length: > 1000 })
            {
                rowErrors.Add("Mô tả không được vượt quá 1.000 ký tự.");
            }

            if (rowErrors.Count > 0)
            {
                issues.Add(new InventoryImportIssue(row.RowNumber, codeOrNull, string.Join(" ", rowErrors)));
                continue;
            }

            if (code.Length > 0 && await items.ExistsByCodeAsync(clinicId, code, null, ct))
            {
                issues.Add(new InventoryImportIssue(
                    row.RowNumber,
                    codeOrNull,
                    $"Mã vật tư '{code}' đã tồn tại trong phòng khám."));
                continue;
            }

            var createResult = await createHandler.Handle(command, ct);
            if (createResult.IsFailure)
            {
                issues.Add(new InventoryImportIssue(row.RowNumber, codeOrNull, createResult.Error!.Message));
                continue;
            }

            imported++;
        }

        var errors = issues
            .OrderBy(issue => issue.Row)
            .ThenBy(issue => issue.Code, StringComparer.OrdinalIgnoreCase)
            .ToArray();

        return Result<InventoryImportResult>.Success(
            new InventoryImportResult(parsed.TotalRows, imported, errors.Length, errors));
    }
}
