using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Inventory;

namespace DentalManagement.Api.Services;

public sealed record MedicineExcelExportResult(byte[] Content, string FileName);

public sealed record MedicineImportResult(
    int TotalRows,
    int Imported,
    int Updated,
    int Skipped,
    IReadOnlyList<MedicineImportIssue> Errors);

public sealed class MedicineExcelService(
    IInventoryItemRepository inventory,
    IClinicRepository clinics,
    IClock clock)
{
    public const string XlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string TemplateFileName = "mau-danh-muc-thuoc-nha-khoa.xlsx";

    public byte[] GetTemplate() => MedicineExcelWorkbook.BuildTemplate();

    public async Task<Result<MedicineExcelExportResult>> ExportAsync(Guid clinicId, CancellationToken ct)
    {
        var clinic = await clinics.GetByIdAsync(clinicId, ct);
        var items = await inventory.ListByClinicAsync(clinicId, null, ct);
        var medicines = items
            .Where(item => item.IsActive && item.Medicine is not null)
            .Select(item => new MedicineExportRow(
                item.Code,
                item.Name,
                item.Category,
                item.Unit,
                item.Medicine!.Route,
                item.Medicine.Instructions,
                item.Medicine.DescriptionHtml,
                item.CreatedAt))
            .ToArray();

        var generatedAt = clock.UtcNow.ToOffset(AppointmentSchedule.ClinicOffset);
        var content = MedicineExcelWorkbook.BuildExport(clinic?.Name ?? "Phòng khám", medicines, generatedAt);
        return Result<MedicineExcelExportResult>.Success(
            new MedicineExcelExportResult(content, $"danh-muc-thuoc-{generatedAt:yyyyMMdd}.xlsx"));
    }

    public async Task<Result<MedicineImportResult>> ImportAsync(Guid clinicId, Stream xlsx, CancellationToken ct)
    {
        MedicineImportParseResult parsed;
        try
        {
            parsed = MedicineExcelWorkbook.ParseImport(xlsx);
        }
        catch (InvalidDataException ex)
        {
            return Result<MedicineImportResult>.Failure("medicine.import_invalid_file", ex.Message);
        }

        if (parsed.Rows.Count == 0 && parsed.Issues.Count == 0)
        {
            return Result<MedicineImportResult>.Failure("medicine.import_invalid_file", "Tệp không có dòng dữ liệu.");
        }

        var existing = await inventory.ListByClinicAsync(clinicId, null, ct);
        var byCode = new Dictionary<string, InventoryItem>(StringComparer.OrdinalIgnoreCase);
        var byName = new Dictionary<string, InventoryItem>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in existing)
        {
            if (!string.IsNullOrWhiteSpace(item.Code))
            {
                byCode[item.Code] = item;
            }

            if (item.IsActive && item.Medicine is not null)
            {
                byName[NormalizeName(item.Name)] = item;
            }
        }

        var issues = new List<MedicineImportIssue>(parsed.Issues);
        var imported = 0;
        var updated = 0;
        var now = clock.UtcNow;

        foreach (var row in parsed.Rows)
        {
            var descriptionHtml = MedicineExcelWorkbook.HtmlFromPlainText(row.Description);
            if (descriptionHtml is { Length: > 30000 })
            {
                issues.Add(new MedicineImportIssue(row.RowNumber, CodeOrNull(row.Code), "Mô tả vượt quá 30.000 ký tự sau khi chuyển đổi."));
                continue;
            }

            var normalizedName = NormalizeName(row.Name);
            var code = row.Code;

            if (code.Length > 0 && byCode.TryGetValue(code, out var current))
            {
                if (current.Medicine is null)
                {
                    issues.Add(new MedicineImportIssue(row.RowNumber, code,
                        $"Mã thuốc '{code}' đã được dùng cho vật tư không phải thuốc."));
                    continue;
                }

                if (!current.IsActive)
                {
                    issues.Add(new MedicineImportIssue(row.RowNumber, code,
                        $"Thuốc với mã '{code}' đã ngừng sử dụng. Vui lòng kích hoạt lại trước khi cập nhật."));
                    continue;
                }

                if (byName.TryGetValue(normalizedName, out var sameName) && sameName.Id != current.Id)
                {
                    issues.Add(new MedicineImportIssue(row.RowNumber, code,
                        $"Tên thuốc '{row.Name}' đã tồn tại với mã '{sameName.Code}'."));
                    continue;
                }

                var previousName = NormalizeName(current.Name);
                var update = current.Update(row.Name, row.Category, row.Unit, current.MinimumStock, current.Description, true, now);
                if (update.IsFailure)
                {
                    issues.Add(new MedicineImportIssue(row.RowNumber, code, update.Error!.Message));
                    continue;
                }

                current.SetMedicineDetails(new MedicineDetails(row.Route.Trim(), row.Instructions, descriptionHtml));
                try
                {
                    await inventory.ReplaceAsync(current, ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    issues.Add(new MedicineImportIssue(row.RowNumber, code, "Không lưu được thuốc vào cơ sở dữ liệu."));
                    continue;
                }

                if (!string.Equals(previousName, normalizedName, StringComparison.OrdinalIgnoreCase) &&
                    byName.TryGetValue(previousName, out var mapped) && mapped.Id == current.Id)
                {
                    byName.Remove(previousName);
                }

                byName[normalizedName] = current;
                byCode[current.Code] = current;
                updated++;
                continue;
            }

            if (byName.TryGetValue(normalizedName, out var duplicateName))
            {
                issues.Add(new MedicineImportIssue(row.RowNumber, CodeOrNull(code),
                    $"Tên thuốc '{row.Name}' đã tồn tại với mã '{duplicateName.Code}'."));
                continue;
            }

            if (code.Length == 0)
            {
                do
                {
                    code = $"TH-{Guid.NewGuid():N}"[..15];
                } while (byCode.ContainsKey(code));
            }

            var created = InventoryItem.Create(clinicId, code, row.Name, row.Category, row.Unit, 0, null, now);
            if (created.IsFailure)
            {
                issues.Add(new MedicineImportIssue(row.RowNumber, CodeOrNull(code), created.Error!.Message));
                continue;
            }

            var item = created.Value!;
            item.SetMedicineDetails(new MedicineDetails(row.Route.Trim(), row.Instructions, descriptionHtml));
            try
            {
                await inventory.AddAsync(item, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                issues.Add(new MedicineImportIssue(row.RowNumber, CodeOrNull(code), "Không lưu được thuốc vào cơ sở dữ liệu."));
                continue;
            }

            byCode[item.Code] = item;
            byName[normalizedName] = item;
            imported++;
        }

        var errors = issues.OrderBy(issue => issue.Row).ThenBy(issue => issue.Code, StringComparer.OrdinalIgnoreCase).ToArray();
        return Result<MedicineImportResult>.Success(
            new MedicineImportResult(parsed.TotalRows, imported, updated, errors.Length, errors));
    }

    private static string? CodeOrNull(string code) => string.IsNullOrWhiteSpace(code) ? null : code;

    private static string NormalizeName(string value) =>
        string.Join(' ', value.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();
}
