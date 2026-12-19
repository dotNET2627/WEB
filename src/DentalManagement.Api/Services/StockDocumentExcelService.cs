using System.Security.Cryptography;
using System.Text;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Inventory;

namespace DentalManagement.Api.Services;

public sealed record StockDocumentExcelExportResult(byte[] Content, string FileName);

public sealed record StockDocumentImportResult(
    int TotalRows,
    int TotalGroups,
    int Imported,
    int Skipped,
    IReadOnlyList<StockDocumentImportIssue> Errors);

public sealed class StockDocumentExcelService(
    IStockDocumentRepository documents,
    ISupplierRepository suppliers,
    IInventoryItemRepository items,
    IInventoryBatchRepository batches,
    IClinicRepository clinics,
    StockDocumentsService stock,
    IClock clock)
{
    public const string XlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    public byte[] GetTemplate(StockDocumentExcelKind kind) => StockDocumentExcelWorkbook.LoadDataTemplate(kind);

    public async Task<Result<StockDocumentExcelExportResult>> ExportAsync(
        Guid clinicId, StockDocumentKind kind, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        if (kind is not (StockDocumentKind.Receipt or StockDocumentKind.Issue))
            return Result<StockDocumentExcelExportResult>.Failure("inventory.invalid_kind", "Chỉ hỗ trợ xuất phiếu nhập hoặc phiếu xuất.");
        if (from > to)
            return Result<StockDocumentExcelExportResult>.Failure("inventory.invalid_date", "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");

        var clinic = await clinics.GetByIdAsync(clinicId, ct);
        if (clinic is null)
            return Result<StockDocumentExcelExportResult>.Failure("clinic.not_found", "Không tìm thấy chi nhánh.");

        var collected = new List<StockDocument>();
        for (var page = 1; ; page++)
        {
            var result = await stock.ListAsync(clinicId, kind, new PagedQuery(page, 100), ct);
            if (result.Items.Count == 0) break;
            collected.AddRange(result.Items);
            if (collected.Count >= result.TotalCount || page >= 1000) break;
        }

        var filtered = collected.Where(doc =>
        {
            var date = EffectiveDate(doc);
            return (from is null || date >= from.Value) && (to is null || date <= to.Value);
        }).ToArray();

        var generatedAt = clock.UtcNow.ToOffset(AppointmentSchedule.ClinicOffset);
        var content = StockDocumentExcelWorkbook.BuildExport(kind, clinic.Name, filtered, generatedAt);
        var prefix = kind == StockDocumentKind.Receipt ? "phieu-nhap-kho" : "phieu-xuat-kho";
        return Result<StockDocumentExcelExportResult>.Success(
            new StockDocumentExcelExportResult(content, $"{prefix}-{generatedAt:yyyyMMdd}.xlsx"));
    }

    public async Task<Result<StockDocumentImportResult>> ImportAsync(
        Guid clinicId, Guid actorId, StockDocumentExcelKind kind, Stream xlsx, CancellationToken ct)
    {
        StockDocumentImportParseResult parsed;
        try
        {
            parsed = StockDocumentExcelWorkbook.ParseImport(kind, xlsx);
        }
        catch (InvalidDataException ex)
        {
            return Result<StockDocumentImportResult>.Failure("inventory.import_invalid_file", ex.Message);
        }

        if (parsed.Rows.Count == 0 && parsed.Issues.Count == 0)
            return Result<StockDocumentImportResult>.Failure("inventory.import_invalid_file", "Tệp không có dòng dữ liệu.");

        var clinicItems = await items.ListByClinicAsync(clinicId, null, ct);
        var itemsByCode = clinicItems
            .GroupBy(item => item.Code, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.ToArray(), StringComparer.OrdinalIgnoreCase);

        var supplierList = new List<Supplier>();
        for (var page = 1; ; page++)
        {
            var result = await suppliers.ListAsync(clinicId, null, true, new PagedQuery(page, 100), ct);
            if (result.Items.Count == 0) break;
            supplierList.AddRange(result.Items);
            if (supplierList.Count >= result.TotalCount || page >= 100) break;
        }
        var suppliersByName = supplierList
            .GroupBy(supplier => NormalizeName(supplier.Name), StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.First(), StringComparer.OrdinalIgnoreCase);

        var batchesByKey = new Dictionary<string, InventoryBatch[]>(StringComparer.OrdinalIgnoreCase);
        if (kind == StockDocumentExcelKind.Issue)
        {
            var clinicBatches = await batches.ListByClinicAsync(clinicId, ct);
            foreach (var group in clinicBatches.GroupBy(b => BatchKey(b.InventoryItemId, b.BatchNumber), StringComparer.OrdinalIgnoreCase))
                batchesByKey[group.Key] = group.ToArray();
        }

        var issues = new List<StockDocumentImportIssue>(parsed.Issues);
        var skippedGroups = new HashSet<string>(
            parsed.Issues.Where(issue => !string.IsNullOrWhiteSpace(issue.Group)).Select(issue => issue.Group!),
            StringComparer.OrdinalIgnoreCase);
        var grouped = parsed.Rows
            .GroupBy(row => row.Group, StringComparer.OrdinalIgnoreCase)
            .OrderBy(group => group.Min(row => row.RowNumber))
            .ToArray();
        var imported = 0;

        foreach (var groupRows in grouped)
        {
            var group = groupRows.Key;
            if (skippedGroups.Contains(group)) continue;
            var rows = groupRows.OrderBy(row => row.RowNumber).ToArray();
            var first = rows[0];

            var mismatch = rows.Skip(1).FirstOrDefault(row => !SameGroupMeta(first, row, kind));
            if (mismatch is not null)
            {
                issues.Add(new StockDocumentImportIssue(mismatch.RowNumber, group,
                    $"Thông tin phiếu (ngày, nhà cung cấp/chứng từ/đã thanh toán/ghi chú/mục đích) phải thống nhất trong nhóm '{group}'."));
                skippedGroups.Add(group);
                continue;
            }

            var requestId = RequestId(clinicId, kind, group);
            if (await documents.GetAsync(requestId, ct) is { } existing)
            {
                issues.Add(new StockDocumentImportIssue(first.RowNumber, group,
                    $"Nhóm phiếu '{group}' đã được nhập trước đó (phiếu {existing.Number})."));
                skippedGroups.Add(group);
                continue;
            }

            if (kind == StockDocumentExcelKind.Receipt)
            {
                Guid? supplierId = null;
                if (!string.IsNullOrWhiteSpace(first.SupplierName))
                {
                    if (!suppliersByName.TryGetValue(NormalizeName(first.SupplierName), out var supplier))
                    {
                        issues.Add(new StockDocumentImportIssue(first.RowNumber, group,
                            $"Không tìm thấy nhà cung cấp đang hoạt động '{first.SupplierName}'."));
                        skippedGroups.Add(group);
                        continue;
                    }
                    supplierId = supplier.Id;
                }

                var lines = new List<ReceiptLine>();
                var rowErrors = new List<StockDocumentImportIssue>();
                foreach (var row in rows)
                {
                    if (!itemsByCode.TryGetValue(row.ItemCode!, out var matches) || matches.FirstOrDefault(item => item.IsActive) is not { } item)
                    {
                        rowErrors.Add(new StockDocumentImportIssue(row.RowNumber, group,
                            $"Không tìm thấy vật tư đang hoạt động với mã '{row.ItemCode}' trong chi nhánh."));
                        continue;
                    }
                    if (row.ExpirationDate is null || string.IsNullOrWhiteSpace(row.BatchNumber))
                    {
                        rowErrors.Add(new StockDocumentImportIssue(row.RowNumber, group, "Thiếu số lô hoặc hạn sử dụng."));
                        continue;
                    }
                    lines.Add(new ReceiptLine(item.Id, row.BatchNumber, row.ExpirationDate.Value, row.Quantity, row.UnitCost));
                }
                if (rowErrors.Count > 0)
                {
                    issues.AddRange(rowErrors);
                    skippedGroups.Add(group);
                    continue;
                }

                var request = new StockReceiptRequest(requestId, supplierId, first.Reference, first.Note, lines,
                    first.PostingDate, first.Paid ?? true);
                var result = await stock.PostReceiptAsync(clinicId, actorId, request, ct);
                if (result.IsFailure)
                {
                    issues.Add(new StockDocumentImportIssue(first.RowNumber, group, result.Error!.Message));
                    skippedGroups.Add(group);
                    continue;
                }
                imported++;
            }
            else
            {
                var purpose = first.Purpose ?? StockIssuePurpose.Procedure;
                var lines = new List<IssueLine>();
                var rowErrors = new List<StockDocumentImportIssue>();
                foreach (var row in rows)
                {
                    if (!itemsByCode.TryGetValue(row.ItemCode!, out var matches) || matches.Length == 0)
                    {
                        rowErrors.Add(new StockDocumentImportIssue(row.RowNumber, group,
                            $"Không tìm thấy vật tư với mã '{row.ItemCode}' trong chi nhánh."));
                        continue;
                    }
                    var item = matches[0];
                    Guid? batchId = null;
                    if (!string.IsNullOrWhiteSpace(row.BatchNumber))
                    {
                        if (!batchesByKey.TryGetValue(BatchKey(item.Id, row.BatchNumber), out var found) || found.Length == 0)
                        {
                            rowErrors.Add(new StockDocumentImportIssue(row.RowNumber, group,
                                $"Không tìm thấy lô '{row.BatchNumber}' của vật tư '{row.ItemCode}' trong chi nhánh."));
                            continue;
                        }
                        if (found.Length > 1)
                        {
                            rowErrors.Add(new StockDocumentImportIssue(row.RowNumber, group,
                                $"Có nhiều lô cùng số lô '{row.BatchNumber}' cho vật tư '{row.ItemCode}'. Vui lòng chọn lô trực tiếp trên màn hình."));
                            continue;
                        }
                        batchId = found[0].Id;
                    }
                    else if (purpose == StockIssuePurpose.Disposal)
                    {
                        rowErrors.Add(new StockDocumentImportIssue(row.RowNumber, group, "Số lô là bắt buộc khi xuất hủy."));
                        continue;
                    }
                    lines.Add(new IssueLine(item.Id, row.Quantity, batchId));
                }
                if (rowErrors.Count > 0)
                {
                    issues.AddRange(rowErrors);
                    skippedGroups.Add(group);
                    continue;
                }

                var byLot = purpose != StockIssuePurpose.Disposal && rows.Any(row => !string.IsNullOrWhiteSpace(row.BatchNumber));
                if (byLot && (first.PostingDate is null || string.IsNullOrWhiteSpace(first.Reference)))
                {
                    issues.Add(new StockDocumentImportIssue(first.RowNumber, group,
                        "Khi chỉ định số lô cho phiếu xuất sử dụng, cần nhập Ngày xuất và Số chứng từ."));
                    skippedGroups.Add(group);
                    continue;
                }

                var request = new StockIssueRequest(requestId, purpose, first.Note, lines, first.PostingDate, first.Reference);
                var result = await stock.PostIssueAsync(clinicId, actorId, request, ct);
                if (result.IsFailure)
                {
                    issues.Add(new StockDocumentImportIssue(first.RowNumber, group, result.Error!.Message));
                    skippedGroups.Add(group);
                    continue;
                }
                imported++;
            }
        }

        var errors = issues
            .OrderBy(issue => issue.Row)
            .ThenBy(issue => issue.Group, StringComparer.OrdinalIgnoreCase)
            .ToArray();
        return Result<StockDocumentImportResult>.Success(
            new StockDocumentImportResult(parsed.TotalRows, parsed.TotalGroups, imported, skippedGroups.Count, errors));
    }

    private static bool SameGroupMeta(StockDocumentImportRow first, StockDocumentImportRow row, StockDocumentExcelKind kind)
    {
        if (first.PostingDate != row.PostingDate) return false;
        if (kind == StockDocumentExcelKind.Receipt)
        {
            return string.Equals(first.SupplierName ?? string.Empty, row.SupplierName ?? string.Empty, StringComparison.OrdinalIgnoreCase)
                && string.Equals(first.Reference ?? string.Empty, row.Reference ?? string.Empty, StringComparison.OrdinalIgnoreCase)
                && first.Paid == row.Paid
                && string.Equals(first.Note ?? string.Empty, row.Note ?? string.Empty, StringComparison.OrdinalIgnoreCase);
        }
        return first.Purpose == row.Purpose
            && string.Equals(first.Reference ?? string.Empty, row.Reference ?? string.Empty, StringComparison.OrdinalIgnoreCase)
            && string.Equals(first.Note ?? string.Empty, row.Note ?? string.Empty, StringComparison.OrdinalIgnoreCase);
    }

    private static Guid RequestId(Guid clinicId, StockDocumentExcelKind kind, string group)
    {
        var value = $"{clinicId:N}/{kind}/{group.Trim().ToUpperInvariant()}";
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return new Guid(hash.AsSpan(0, 16));
    }

    private static string BatchKey(Guid itemId, string batchNumber) =>
        $"{itemId:N}|{batchNumber.Trim().ToUpperInvariant()}";

    private static string NormalizeName(string value) =>
        string.Join(' ', value.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();

    private static DateOnly EffectiveDate(StockDocument doc) =>
        doc.PostingDate ?? DateOnly.FromDateTime(doc.CreatedAt.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
}
