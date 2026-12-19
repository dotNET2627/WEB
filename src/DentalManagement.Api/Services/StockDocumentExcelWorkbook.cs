using System.Globalization;
using System.Text.RegularExpressions;
using ClosedXML.Excel;
using DentalManagement.Application.Appointments;
using DentalManagement.Domain.Inventory;

namespace DentalManagement.Api.Services;

public enum StockDocumentExcelKind { Receipt, Issue }

public sealed record StockDocumentImportRow(
    int RowNumber,
    string Group,
    DateOnly? PostingDate,
    string? SupplierName,
    string? Reference,
    bool? Paid,
    string? Note,
    StockIssuePurpose? Purpose,
    string? ItemCode,
    string? BatchNumber,
    DateOnly? ExpirationDate,
    int Quantity,
    decimal UnitCost);

public sealed record StockDocumentImportIssue(int Row, string? Group, string Message);

public sealed record StockDocumentImportParseResult(
    IReadOnlyList<StockDocumentImportRow> Rows,
    IReadOnlyList<StockDocumentImportIssue> Issues,
    int TotalRows,
    int TotalGroups);

public static class StockDocumentExcelWorkbook
{
    public const string SheetReceipt = "Phiếu nhập";
    public const string SheetIssue = "Phiếu xuất";
    public const string SheetGuide = "Hướng dẫn";
    public const string SheetItems = "Danh mục vật tư";
    public const int MaxImportRows = 1000;
    public const int MaxLinesPerGroup = 50;

    private const int HeaderRow = 4;
    private const int FirstDataRow = 5;

    private static readonly XLColor BrandTeal = XLColor.FromHtml("#0E6B6B");
    private static readonly XLColor BrandTealLight = XLColor.FromHtml("#E6F2F2");
    private static readonly XLColor BorderGrey = XLColor.FromHtml("#D9DEE3");
    private static readonly XLColor ZebraFill = XLColor.FromHtml("#F6F8F8");
    private static readonly XLColor MutedText = XLColor.FromHtml("#5B6770");
    private static readonly XLColor White = XLColor.FromHtml("#FFFFFF");

    private static readonly string[] ReceiptHeaders =
    [
        "Nhóm phiếu", "Ngày nhập", "Nhà cung cấp", "Số chứng từ", "Đã thanh toán", "Ghi chú",
        "Mã vật tư", "Tên vật tư", "Số lô", "Hạn sử dụng", "Số lượng", "Đơn giá"
    ];

    private static readonly string[] IssueHeaders =
    [
        "Nhóm phiếu", "Ngày xuất", "Mục đích", "Số chứng từ", "Ghi chú",
        "Mã vật tư", "Tên vật tư", "Số lô", "Số lượng"
    ];

    private static readonly string[] SummaryHeaders =
    [
        "STT", "Số phiếu", "Ngày", "Loại", "Nhà cung cấp / Bệnh nhân", "Số chứng từ",
        "Trạng thái", "Thanh toán", "Số dòng", "Tổng tiền", "Ghi chú"
    ];

    private static readonly string[] DetailHeaders =
    [
        "STT", "Số phiếu", "Ngày", "Mục đích", "Mã vật tư", "Tên vật tư", "Đơn vị",
        "Số lô", "Hạn sử dụng", "Số lượng", "Đơn giá", "Thành tiền"
    ];

    public const string ResourceReceiptTemplate = "DentalManagement.Api.Templates.mau-phieu-nhap-kho.xlsx";
    public const string ResourceIssueTemplate = "DentalManagement.Api.Templates.mau-phieu-xuat-kho.xlsx";

    public static byte[] LoadDataTemplate(StockDocumentExcelKind kind)
    {
        var resourceName = kind == StockDocumentExcelKind.Receipt ? ResourceReceiptTemplate : ResourceIssueTemplate;
        using var stream = typeof(StockDocumentExcelWorkbook).Assembly.GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"Không tìm thấy tài nguyên file mẫu '{resourceName}'.");
        using var ms = new MemoryStream();
        stream.CopyTo(ms);
        return ms.ToArray();
    }

    public static string SheetName(StockDocumentExcelKind kind) =>
        kind == StockDocumentExcelKind.Receipt ? SheetReceipt : SheetIssue;

    public static byte[] BuildTemplate(StockDocumentExcelKind kind, IReadOnlyList<InventoryItem> activeItems, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(activeItems);
        var receipt = kind == StockDocumentExcelKind.Receipt;
        var items = activeItems
            .Where(item => item.IsActive)
            .OrderBy(item => item.Code, StringComparer.OrdinalIgnoreCase)
            .ThenBy(item => item.Name, StringComparer.OrdinalIgnoreCase)
            .ToArray();
        var headers = receipt ? ReceiptHeaders : IssueHeaders;
        var columnCount = headers.Length;

        using var workbook = new XLWorkbook();
        var ws = workbook.AddWorksheet(SheetName(kind));
        var guide = workbook.AddWorksheet(SheetGuide);
        var catalog = workbook.AddWorksheet(SheetItems);

        ws.Cell(1, 1).Value = receipt ? "MẪU NHẬP PHIẾU NHẬP KHO" : "MẪU NHẬP PHIẾU XUẤT KHO";
        ws.Range(1, 1, 1, columnCount).Merge();
        ws.Range(1, 1, 1, columnCount).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, columnCount).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, columnCount).Style.Font.Bold = true;
        ws.Range(1, 1, 1, columnCount).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, columnCount).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, columnCount).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 32;

        ws.Cell(2, 1).Value = "Nhập hoặc sửa trực tiếp các dòng bên dưới. Mỗi Nhóm phiếu là một phiếu kho; giữ nguyên tên cột. Xóa các dòng mẫu không dùng.";
        ws.Range(2, 1, 2, columnCount).Merge();
        ws.Range(2, 1, 2, columnCount).Style.Font.Italic = true;
        ws.Range(2, 1, 2, columnCount).Style.Font.FontColor = MutedText;
        ws.Range(2, 1, 2, columnCount).Style.Alignment.WrapText = true;
        ws.Range(2, 1, 2, columnCount).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(2).Height = 24;
        ws.Row(3).Height = 8;

        for (var c = 0; c < headers.Length; c++)
        {
            ws.Cell(HeaderRow, c + 1).Value = headers[c];
        }

        var headerRange = ws.Range(HeaderRow, 1, HeaderRow, columnCount);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        headerRange.Style.Alignment.WrapText = true;
        ApplyThinBorder(headerRange);
        ws.Row(HeaderRow).Height = 30;

        var sampleItems = items.Take(2).ToArray();
        var row = FirstDataRow;
        if (sampleItems.Length > 0)
        {
            for (var i = 0; i < sampleItems.Length; i++)
            {
                var item = sampleItems[i];
                if (receipt)
                {
                    ws.Cell(row, 1).Value = "PN-MAU-01";
                    ws.Cell(row, 2).Value = today.ToDateTime(TimeOnly.MinValue);
                    ws.Cell(row, 2).Style.DateFormat.Format = "dd/MM/yyyy";
                    ws.Cell(row, 4).Value = "HD-MAU-01";
                    ws.Cell(row, 5).Value = "Có";
                    ws.Cell(row, 6).Value = "Dòng mẫu - xóa hoặc sửa trước khi nhập";
                    ws.Cell(row, 7).Value = item.Code;
                    ws.Cell(row, 8).Value = item.Name;
                    ws.Cell(row, 9).Value = "LO-MAU-01";
                    ws.Cell(row, 10).Value = today.AddYears(1).ToDateTime(TimeOnly.MinValue);
                    ws.Cell(row, 10).Style.DateFormat.Format = "dd/MM/yyyy";
                    ws.Cell(row, 11).Value = 10;
                    ws.Cell(row, 12).Value = 0;
                    ws.Cell(row, 12).Style.NumberFormat.Format = "#,##0";
                }
                else
                {
                    ws.Cell(row, 1).Value = "PX-MAU-01";
                    ws.Cell(row, 2).Value = today.ToDateTime(TimeOnly.MinValue);
                    ws.Cell(row, 2).Style.DateFormat.Format = "dd/MM/yyyy";
                    ws.Cell(row, 3).Value = "Procedure";
                    ws.Cell(row, 5).Value = "Dòng mẫu - xóa hoặc sửa trước khi nhập";
                    ws.Cell(row, 6).Value = item.Code;
                    ws.Cell(row, 7).Value = item.Name;
                    ws.Cell(row, 9).Value = 1;
                }

                var rowRange = ws.Range(row, 1, row, columnCount);
                ApplyThinBorder(rowRange);
                rowRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                if (i % 2 == 1) rowRange.Style.Fill.BackgroundColor = ZebraFill;
                ws.Cell(row, 1).Style.Font.Bold = true;
                if (receipt)
                {
                    ws.Cell(row, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                    ws.Cell(row, 12).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
                }
                else
                {
                    ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                    ws.Cell(row, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                }
                ws.Row(row).Height = 26;
                row++;
            }
        }

        var lastRow = Math.Max(HeaderRow, row - 1);
        if (receipt)
        {
            SetColumnWidths(ws, 18, 14, 26, 20, 15, 34, 16, 34, 18, 14, 12, 14);
        }
        else
        {
            SetColumnWidths(ws, 18, 14, 16, 20, 34, 16, 34, 18, 12);
        }

        ws.SheetView.FreezeRows(4);
        ws.Range(HeaderRow, 1, Math.Max(HeaderRow + 1, lastRow), columnCount).SetAutoFilter();
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(HeaderRow, HeaderRow);
        ws.PageSetup.SetCenterHorizontally();
        ws.PageSetup.Header.Center.AddText(receipt ? "MẪU PHIẾU NHẬP KHO" : "MẪU PHIẾU XUẤT KHO", XLHFOccurrence.AllPages);
        ws.PageSetup.Footer.Right.AddText("Trang &P/&N", XLHFOccurrence.AllPages);

        BuildGuideSheet(guide, kind);
        BuildItemCatalogSheet(catalog, items);
        catalog.Visibility = XLWorksheetVisibility.Hidden;
        ws.SetTabActive();
        ws.SetTabSelected();

        return Save(workbook);
    }

    public static byte[] BuildExport(
        StockDocumentKind kind,
        string clinicName,
        IReadOnlyList<StockDocument> documents,
        DateTimeOffset generatedAt)
    {
        ArgumentNullException.ThrowIfNull(documents);
        if (kind is not (StockDocumentKind.Receipt or StockDocumentKind.Issue))
        {
            throw new ArgumentOutOfRangeException(nameof(kind), "Chỉ hỗ trợ phiếu nhập hoặc phiếu xuất.");
        }

        var receipt = kind == StockDocumentKind.Receipt;
        var clinicLabel = string.IsNullOrWhiteSpace(clinicName) ? "Phòng khám" : clinicName.Trim();
        var ordered = documents
            .OrderBy(doc => EffectiveDate(doc))
            .ThenBy(doc => doc.Number, StringComparer.OrdinalIgnoreCase)
            .ToArray();

        using var workbook = new XLWorkbook();
        var summary = workbook.AddWorksheet("Tổng hợp");
        var detail = workbook.AddWorksheet("Chi tiết");

        var kindLabel = receipt ? "Phiếu nhập" : "Phiếu xuất";
        var title = receipt ? "DANH SÁCH PHIẾU NHẬP KHO" : "DANH SÁCH PHIẾU XUẤT KHO";
        var summaryLastRow = WriteTitleAndHeader(summary, title, clinicLabel, generatedAt,
            $"Xuất lúc {generatedAt.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)} · {ordered.Length} phiếu", SummaryHeaders);
        var detailLastRow = WriteTitleAndHeader(detail, title + " - CHI TIẾT", clinicLabel, generatedAt,
            $"Xuất lúc {generatedAt.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)} · {ordered.Sum(doc => doc.Lines.Count)} dòng", DetailHeaders);

        // Summary rows.
        var summaryRow = FirstDataRow;
        for (var i = 0; i < ordered.Length; i++)
        {
            var doc = ordered[i];
            var date = EffectiveDate(doc);
            var total = doc.Lines.Sum(line => line.Quantity * line.UnitCost);
            summary.Cell(summaryRow, 1).Value = i + 1;
            summary.Cell(summaryRow, 2).Value = doc.Number;
            summary.Cell(summaryRow, 3).Value = date.ToDateTime(TimeOnly.MinValue);
            summary.Cell(summaryRow, 3).Style.DateFormat.Format = "dd/MM/yyyy";
            summary.Cell(summaryRow, 4).Value = kindLabel + (receipt || doc.IssuePurpose is null ? string.Empty : " · " + PurposeLabel(doc.IssuePurpose.Value));
            summary.Cell(summaryRow, 5).Value = receipt
                ? doc.SupplierName ?? "—"
                : doc.PatientName ?? (doc.IssuePurpose == StockIssuePurpose.Disposal ? "Xuất hủy" : "—");
            summary.Cell(summaryRow, 6).Value = doc.ExternalReference ?? string.Empty;
            summary.Cell(summaryRow, 7).Value = StatusLabel(doc.Status);
            summary.Cell(summaryRow, 8).Value = receipt ? PaymentLabel(doc.Paid) : "—";
            summary.Cell(summaryRow, 9).Value = doc.Lines.Count;
            summary.Cell(summaryRow, 10).Value = total;
            summary.Cell(summaryRow, 10).Style.NumberFormat.Format = "#,##0";
            summary.Cell(summaryRow, 11).Value = doc.Note ?? string.Empty;
            ApplyExportRowStyle(summary, summaryRow, SummaryHeaders.Length, i);
            summaryRow++;
        }

        var summaryDataLast = summaryRow - 1;
        summary.Cell(summaryRow, 1).Value = "Tổng cộng";
        summary.Range(summaryRow, 1, summaryRow, 3).Merge();
        summary.Cell(summaryRow, 4).Value = "Số phiếu";
        if (ordered.Length > 0)
        {
            summary.Cell(summaryRow, 5).FormulaA1 = $"COUNTA(B{FirstDataRow}:B{summaryDataLast})";
            summary.Cell(summaryRow, 10).FormulaA1 = $"SUM(J{FirstDataRow}:J{summaryDataLast})";
        }
        else
        {
            summary.Cell(summaryRow, 5).Value = 0;
            summary.Cell(summaryRow, 10).Value = 0;
        }
        ApplyTotalsRowStyle(summary, summaryRow, SummaryHeaders.Length);
        FinishSheet(summary, summaryRow, SummaryHeaders.Length, receipt
            ? [8, 22, 12, 24, 26, 20, 14, 16, 10, 16, 34]
            : [8, 22, 12, 24, 26, 20, 14, 16, 10, 16, 34]);

        // Detail rows.
        var detailRow = FirstDataRow;
        var lineIndex = 0;
        foreach (var doc in ordered)
        {
            var date = EffectiveDate(doc);
            foreach (var line in doc.Lines)
            {
                detail.Cell(detailRow, 1).Value = ++lineIndex;
                detail.Cell(detailRow, 2).Value = doc.Number;
                detail.Cell(detailRow, 3).Value = date.ToDateTime(TimeOnly.MinValue);
                detail.Cell(detailRow, 3).Style.DateFormat.Format = "dd/MM/yyyy";
                detail.Cell(detailRow, 4).Value = receipt ? "Nhập kho" : PurposeLabel(doc.IssuePurpose ?? StockIssuePurpose.Procedure);
                detail.Cell(detailRow, 5).Value = line.ItemCode;
                detail.Cell(detailRow, 6).Value = line.ItemName;
                detail.Cell(detailRow, 7).Value = line.Unit;
                detail.Cell(detailRow, 8).Value = line.BatchNumber;
                detail.Cell(detailRow, 9).Value = line.ExpirationDate.ToDateTime(TimeOnly.MinValue);
                detail.Cell(detailRow, 9).Style.DateFormat.Format = "dd/MM/yyyy";
                detail.Cell(detailRow, 10).Value = line.Quantity;
                detail.Cell(detailRow, 11).Value = line.UnitCost;
                detail.Cell(detailRow, 11).Style.NumberFormat.Format = "#,##0";
                detail.Cell(detailRow, 12).Value = line.Quantity * line.UnitCost;
                detail.Cell(detailRow, 12).Style.NumberFormat.Format = "#,##0";
                ApplyExportRowStyle(detail, detailRow, DetailHeaders.Length, lineIndex - 1);
                detailRow++;
            }
        }

        var detailDataLast = detailRow - 1;
        detail.Cell(detailRow, 1).Value = "Tổng cộng";
        detail.Range(detailRow, 1, detailRow, 9).Merge();
        if (lineIndex > 0)
        {
            detail.Cell(detailRow, 10).FormulaA1 = $"SUM(J{FirstDataRow}:J{detailDataLast})";
            detail.Cell(detailRow, 12).FormulaA1 = $"SUM(L{FirstDataRow}:L{detailDataLast})";
        }
        else
        {
            detail.Cell(detailRow, 10).Value = 0;
            detail.Cell(detailRow, 12).Value = 0;
        }
        ApplyTotalsRowStyle(detail, detailRow, DetailHeaders.Length);
        FinishSheet(detail, detailRow, DetailHeaders.Length, [8, 22, 12, 20, 16, 34, 12, 18, 14, 12, 16, 18]);

        summary.SetTabActive();
        summary.SetTabSelected();

        return Save(workbook);
    }

    public static StockDocumentImportParseResult ParseImport(StockDocumentExcelKind kind, Stream xlsx)
    {
        ArgumentNullException.ThrowIfNull(xlsx);
        var receipt = kind == StockDocumentExcelKind.Receipt;

        XLWorkbook workbook;
        try
        {
            workbook = new XLWorkbook(xlsx);
        }
        catch (Exception ex) when (ex is not InvalidDataException)
        {
            throw new InvalidDataException("Tệp Excel không hợp lệ. Vui lòng chọn tệp .xlsx đúng định dạng.", ex);
        }

        using (workbook)
        {
            var sheet = FindImportSheet(workbook, SheetName(kind));
            if (sheet is null)
                throw new InvalidDataException("Tệp Excel không hợp lệ. Tệp không có trang tính dữ liệu.");

            var (headerRowNumber, map) = FindHeaderRow(sheet);
            var missing = new List<string>();
            if (map.Group is null) missing.Add("Nhóm phiếu");
            if (map.ItemCode is null) missing.Add("Mã vật tư");
            if (map.Quantity is null) missing.Add("Số lượng");
            if (receipt)
            {
                if (map.BatchNumber is null) missing.Add("Số lô");
                if (map.ExpirationDate is null) missing.Add("Hạn sử dụng");
                if (map.UnitCost is null) missing.Add("Đơn giá");
            }
            else
            {
                if (map.Purpose is null) missing.Add("Mục đích");
                if (map.Note is null) missing.Add("Ghi chú");
            }
            if (missing.Count > 0)
                throw new InvalidDataException($"Thiếu cột bắt buộc: {string.Join(", ", missing)}.");

            var lastRow = sheet.LastRowUsed()?.RowNumber() ?? headerRowNumber;
            var dataRows = new List<int>();
            for (var row = headerRowNumber + 1; row <= lastRow; row++)
            {
                if (!IsDataRowBlank(sheet, row, map))
                {
                    dataRows.Add(row);
                    if (dataRows.Count > MaxImportRows)
                        throw new InvalidDataException("Tệp vượt quá 1.000 dòng dữ liệu.");
                }
            }

            var rows = new List<StockDocumentImportRow>();
            var issues = new List<StockDocumentImportIssue>();
            var groupKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var groupCounts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

            foreach (var row in dataRows)
            {
                var errors = new List<string>();
                var group = ReadCellText(sheet.Cell(row, map.Group!.Value)).Trim().ToUpperInvariant();
                if (group.Length == 0)
                    errors.Add("Nhóm phiếu là bắt buộc.");
                else if (group.Length > 50)
                    errors.Add("Nhóm phiếu không được vượt quá 50 ký tự.");
                else if (!GroupRegex().IsMatch(group))
                    errors.Add("Nhóm phiếu chỉ gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.");
                if (group.Length > 0)
                {
                    groupKeys.Add(group);
                    groupCounts[group] = groupCounts.GetValueOrDefault(group) + 1;
                    if (groupCounts[group] == MaxLinesPerGroup + 1)
                        errors.Add($"Nhóm phiếu '{group}' có quá {MaxLinesPerGroup} dòng.");
                }

                var itemCode = ReadCellText(sheet.Cell(row, map.ItemCode!.Value)).Trim().ToUpperInvariant();
                if (itemCode.Length == 0) errors.Add("Mã vật tư là bắt buộc.");
                else if (itemCode.Length > 50) errors.Add("Mã vật tư không được vượt quá 50 ký tự.");

                var quantityOk = TryReadQuantity(sheet, row, map.Quantity!.Value, out var quantity);
                if (!quantityOk) errors.Add("Số lượng phải là số nguyên lớn hơn hoặc bằng 1.");

                DateOnly? postingDate = null;
                var dateColumn = receipt ? map.PostingDate : map.PostingDate;
                if (dateColumn is not null && !TryReadDate(sheet, row, dateColumn.Value, out postingDate))
                    errors.Add(receipt ? "Ngày nhập không hợp lệ (dd/MM/yyyy hoặc yyyy-MM-dd)." : "Ngày xuất không hợp lệ (dd/MM/yyyy hoặc yyyy-MM-dd).");

                if (receipt)
                {
                    var batchNumber = ReadCellText(sheet.Cell(row, map.BatchNumber!.Value)).Trim().ToUpperInvariant();
                    if (batchNumber.Length == 0) errors.Add("Số lô là bắt buộc.");
                    else if (batchNumber.Length > 100) errors.Add("Số lô không được vượt quá 100 ký tự.");

                    DateOnly? expirationDate = null;
                    if (!TryReadDate(sheet, row, map.ExpirationDate!.Value, out expirationDate) || expirationDate is null)
                    {
                        errors.Add("Hạn sử dụng là bắt buộc và phải đúng định dạng dd/MM/yyyy.");
                    }

                    var costOk = TryReadUnitCost(sheet, row, map.UnitCost!.Value, out var unitCost);
                    if (!costOk) errors.Add("Đơn giá phải là số lớn hơn hoặc bằng 0.");

                    var supplier = ReadOptionalText(sheet, row, map.SupplierName);
                    if (supplier is { Length: > 200 }) errors.Add("Nhà cung cấp không được vượt quá 200 ký tự.");
                    var reference = ReadOptionalText(sheet, row, map.Reference);
                    if (reference is { Length: > 100 }) errors.Add("Số chứng từ không được vượt quá 100 ký tự.");
                    var note = ReadOptionalText(sheet, row, map.Note);
                    if (note is { Length: > 1000 }) errors.Add("Ghi chú không được vượt quá 1.000 ký tự.");
                    var paidOk = TryReadPaid(sheet, row, map.Paid, out var paid);
                    if (!paidOk) errors.Add("Đã thanh toán phải là Có/Không hoặc Yes/No.");

                    if (errors.Count > 0)
                    {
                        issues.Add(new StockDocumentImportIssue(row, GroupOrNull(group), string.Join(" ", errors)));
                        continue;
                    }

                    rows.Add(new StockDocumentImportRow(row, group, postingDate, supplier, reference, paid, note,
                        null, itemCode, batchNumber, expirationDate, quantity, unitCost));
                }
                else
                {
                    StockIssuePurpose? purpose = null;
                    var purposeText = ReadOptionalText(sheet, row, map.Purpose) ?? string.Empty;
                    if (!TryParsePurpose(purposeText, out var parsedPurpose))
                        errors.Add("Mục đích phải là Procedure (Sử dụng) hoặc Disposal (Hủy hỏng).");
                    else
                        purpose = parsedPurpose;

                    var note = ReadOptionalText(sheet, row, map.Note);
                    if (note is null) errors.Add("Ghi chú là bắt buộc.");
                    else if (note.Length > 1000) errors.Add("Ghi chú không được vượt quá 1.000 ký tự.");
                    var reference = ReadOptionalText(sheet, row, map.Reference);
                    if (reference is { Length: > 100 }) errors.Add("Số chứng từ không được vượt quá 100 ký tự.");
                    var batchNumber = ReadOptionalText(sheet, row, map.BatchNumber);
                    if (batchNumber is { Length: > 100 }) errors.Add("Số lô không được vượt quá 100 ký tự.");
                    if (purpose == StockIssuePurpose.Disposal && string.IsNullOrWhiteSpace(batchNumber))
                        errors.Add("Số lô là bắt buộc khi xuất hủy.");
                    batchNumber = string.IsNullOrWhiteSpace(batchNumber) ? null : batchNumber.Trim().ToUpperInvariant();

                    if (errors.Count > 0)
                    {
                        issues.Add(new StockDocumentImportIssue(row, GroupOrNull(group), string.Join(" ", errors)));
                        continue;
                    }

                    rows.Add(new StockDocumentImportRow(row, group, postingDate, null, reference, null, note,
                        purpose, itemCode, batchNumber, null, quantity, 0m));
                }
            }

            return new StockDocumentImportParseResult(rows, issues, dataRows.Count, groupKeys.Count);
        }
    }

    private static void BuildGuideSheet(IXLWorksheet ws, StockDocumentExcelKind kind)
    {
        var receipt = kind == StockDocumentExcelKind.Receipt;
        ws.Cell(1, 1).Value = receipt ? "HƯỚNG DẪN NHẬP PHIẾU NHẬP KHO" : "HƯỚNG DẪN NHẬP PHIẾU XUẤT KHO";
        ws.Range(1, 1, 1, 4).Merge();
        ws.Range(1, 1, 1, 4).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, 4).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, 4).Style.Font.Bold = true;
        ws.Range(1, 1, 1, 4).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, 4).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 32;

        var steps = receipt
            ? new[]
            {
                "1. Mỗi Nhóm phiếu (ví dụ PN-20261219-01) là một phiếu nhập; các dòng cùng Nhóm phiếu là các dòng hàng của phiếu đó.",
                "2. Giữ nguyên tên cột ở dòng 4; xóa/sửa nhóm mẫu trước khi nhập. Mỗi nhóm tối đa 50 dòng.",
                "3. Mã vật tư phải có trong sheet ẩn Danh mục vật tư; số lô, hạn sử dụng, số lượng, đơn giá là bắt buộc.",
                "4. Lưu tệp .xlsx (tối đa 5 MB, 1.000 dòng) rồi chọn Nhập Excel tại trang Nhập kho."
            }
            : new[]
            {
                "1. Mỗi Nhóm phiếu (ví dụ PX-20261219-01) là một phiếu xuất; các dòng cùng Nhóm phiếu là các dòng hàng của phiếu đó.",
                "2. Giữ nguyên tên cột ở dòng 4; xóa/sửa nhóm mẫu trước khi nhập. Mỗi nhóm tối đa 50 dòng.",
                "3. Mục đích: Procedure (xuất sử dụng) để trống Số lô để tự động FEFO, hoặc ghi Số lô kèm Ngày xuất + Số chứng từ; Disposal (hủy hỏng) bắt buộc Số lô.",
                "4. Lưu tệp .xlsx (tối đa 5 MB, 1.000 dòng) rồi chọn Nhập Excel tại trang Xuất kho."
            };
        for (var i = 0; i < steps.Length; i++)
        {
            var row = 3 + i;
            ws.Cell(row, 1).Value = steps[i];
            ws.Range(row, 1, row, 4).Merge();
            ws.Range(row, 1, row, 4).Style.Alignment.WrapText = true;
            ws.Range(row, 1, row, 4).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ws.Row(row).Height = 24;
        }

        var headerRow = 8;
        var guideHeaders = new[] { "Tên cột", "Bắt buộc", "Kiểu", "Ghi chú" };
        for (var c = 0; c < guideHeaders.Length; c++) ws.Cell(headerRow, c + 1).Value = guideHeaders[c];
        var guideHeaderRange = ws.Range(headerRow, 1, headerRow, 4);
        guideHeaderRange.Style.Fill.BackgroundColor = BrandTeal;
        guideHeaderRange.Style.Font.FontColor = White;
        guideHeaderRange.Style.Font.Bold = true;
        guideHeaderRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ApplyThinBorder(guideHeaderRange);

        var columns = receipt
            ? new (string Name, string Required, string Type, string Note)[]
            {
                ("Nhóm phiếu", "Có", "Văn bản, tối đa 50 ký tự", "Khóa gom các dòng thành một phiếu nhập; duy nhất trong tệp."),
                ("Ngày nhập", "Không", "dd/MM/yyyy hoặc yyyy-MM-dd", "Để trống dùng thời điểm nhập hiện tại; không được tương lai."),
                ("Nhà cung cấp", "Không", "Văn bản, tối đa 200 ký tự", "Tên nhà cung cấp đang hoạt động (nếu có)."),
                ("Số chứng từ", "Không", "Văn bản, tối đa 100 ký tự", "Số hóa đơn/chứng từ nhập."),
                ("Đã thanh toán", "Không", "Có / Không", "Để trống mặc định Có."),
                ("Ghi chú", "Không", "Văn bản, tối đa 1.000 ký tự", "Ghi chú phiếu nhập."),
                ("Mã vật tư", "Có", "Văn bản, tối đa 50 ký tự", "Mã vật tư đang hoạt động trong chi nhánh."),
                ("Tên vật tư", "Không", "Văn bản", "Chỉ để tham khảo, bỏ qua khi nhập."),
                ("Số lô", "Có", "Văn bản, tối đa 100 ký tự", "Tự viết hoa khi lưu."),
                ("Hạn sử dụng", "Có", "dd/MM/yyyy", "Không được trước ngày nhập."),
                ("Số lượng", "Có", "Số nguyên ≥ 1", "Số lượng nhập của lô."),
                ("Đơn giá", "Có", "Số ≥ 0", "Đơn giá nhập."),
            }
            : new (string Name, string Required, string Type, string Note)[]
            {
                ("Nhóm phiếu", "Có", "Văn bản, tối đa 50 ký tự", "Khóa gom các dòng thành một phiếu xuất; duy nhất trong tệp."),
                ("Ngày xuất", "Không", "dd/MM/yyyy hoặc yyyy-MM-dd", "Bắt buộc nếu chỉ định Số lô cho xuất sử dụng."),
                ("Mục đích", "Có", "Procedure hoặc Disposal", "Procedure: xuất sử dụng; Disposal: xuất hủy."),
                ("Số chứng từ", "Không", "Văn bản, tối đa 100 ký tự", "Bắt buộc nếu chỉ định Số lô cho xuất sử dụng."),
                ("Ghi chú", "Có", "Văn bản, tối đa 1.000 ký tự", "Lý do xuất kho."),
                ("Mã vật tư", "Có", "Văn bản, tối đa 50 ký tự", "Mã vật tư trong chi nhánh."),
                ("Tên vật tư", "Không", "Văn bản", "Chỉ để tham khảo, bỏ qua khi nhập."),
                ("Số lô", "Không", "Văn bản, tối đa 100 ký tự", "Bắt buộc khi Disposal; để trống với Procedure để tự FEFO."),
                ("Số lượng", "Có", "Số nguyên ≥ 1", "Số lượng xuất."),
            };
        for (var i = 0; i < columns.Length; i++)
        {
            var row = headerRow + 1 + i;
            ws.Cell(row, 1).Value = columns[i].Name;
            ws.Cell(row, 2).Value = columns[i].Required;
            ws.Cell(row, 3).Value = columns[i].Type;
            ws.Cell(row, 4).Value = columns[i].Note;
            var rowRange = ws.Range(row, 1, row, 4);
            ApplyThinBorder(rowRange);
            rowRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            rowRange.Style.Alignment.WrapText = true;
            if (i % 2 == 1) rowRange.Style.Fill.BackgroundColor = ZebraFill;
            ws.Cell(row, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 2).Style.Font.Bold = true;
            ws.Cell(row, 2).Style.Font.FontColor = columns[i].Required == "Có" ? BrandTeal : MutedText;
            ws.Row(row).Height = 24;
        }

        var notesRow = headerRow + columns.Length + 2;
        ws.Cell(notesRow, 1).Value = "Lưu ý quan trọng";
        ws.Range(notesRow, 1, notesRow, 4).Style.Font.Bold = true;
        ws.Range(notesRow, 1, notesRow, 4).Style.Font.FontColor = BrandTeal;
        var notes = new[]
        {
            "• Chỉ nhập tệp .xlsx, tối đa 5 MB và 1.000 dòng dữ liệu.",
            "• Nhóm phiếu có bất kỳ dòng lỗi nào sẽ bị bỏ qua toàn bộ; các nhóm hợp lệ khác vẫn được tạo.",
            "• Nhập lại cùng Nhóm phiếu đã tồn tại sẽ được báo bỏ qua, không tạo trùng phiếu.",
            "• Không sửa/hủy phiếu đã ghi sổ qua Excel; hãy thực hiện trên màn hình chứng từ."
        };
        for (var i = 0; i < notes.Length; i++)
        {
            var row = notesRow + 1 + i;
            ws.Cell(row, 1).Value = notes[i];
            ws.Range(row, 1, row, 4).Merge();
            ws.Range(row, 1, row, 4).Style.Alignment.WrapText = true;
            ws.Range(row, 1, row, 4).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ws.Row(row).Height = 20;
        }

        SetColumnWidths(ws, 26, 14, 30, 74);
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetCenterHorizontally();
    }

    private static void BuildItemCatalogSheet(IXLWorksheet ws, IReadOnlyList<InventoryItem> items)
    {
        ws.Cell(1, 1).Value = "Mã vật tư";
        ws.Cell(1, 2).Value = "Tên vật tư";
        ws.Cell(1, 3).Value = "Đơn vị";
        for (var i = 0; i < items.Count; i++)
        {
            ws.Cell(i + 2, 1).Value = items[i].Code;
            ws.Cell(i + 2, 2).Value = items[i].Name;
            ws.Cell(i + 2, 3).Value = items[i].Unit;
        }
        var maxRows = Math.Max(1, items.Count + 1);
        var headerRange = ws.Range(1, 1, 1, 3);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        ApplyThinBorder(ws.Range(1, 1, maxRows, 3));
        ws.Column(1).Width = 22;
        ws.Column(2).Width = 40;
        ws.Column(3).Width = 14;
    }

    private static int WriteTitleAndHeader(IXLWorksheet ws, string title, string clinicName, DateTimeOffset generatedAt,
        string subtitle, string[] headers)
    {
        var columnCount = headers.Length;
        ws.Cell(1, 1).Value = title;
        ws.Range(1, 1, 1, columnCount).Merge();
        ws.Range(1, 1, 1, columnCount).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, columnCount).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, columnCount).Style.Font.Bold = true;
        ws.Range(1, 1, 1, columnCount).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, columnCount).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, columnCount).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 32;

        ws.Cell(2, 1).Value = clinicName;
        ws.Range(2, 1, 2, columnCount).Merge();
        ws.Range(2, 1, 2, columnCount).Style.Fill.BackgroundColor = BrandTealLight;
        ws.Range(2, 1, 2, columnCount).Style.Font.FontColor = BrandTeal;
        ws.Range(2, 1, 2, columnCount).Style.Font.Bold = true;
        ws.Range(2, 1, 2, columnCount).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Row(2).Height = 22;

        ws.Cell(3, 1).Value = subtitle;
        ws.Range(3, 1, 3, columnCount).Merge();
        ws.Range(3, 1, 3, columnCount).Style.Font.FontColor = MutedText;
        ws.Range(3, 1, 3, columnCount).Style.Font.Italic = true;
        ws.Row(3).Height = 20;

        for (var c = 0; c < headers.Length; c++) ws.Cell(HeaderRow, c + 1).Value = headers[c];
        var headerRange = ws.Range(HeaderRow, 1, HeaderRow, columnCount);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        headerRange.Style.Alignment.WrapText = true;
        ApplyThinBorder(headerRange);
        ws.Row(HeaderRow).Height = 30;
        return HeaderRow;
    }

    private static void ApplyExportRowStyle(IXLWorksheet ws, int row, int columnCount, int index)
    {
        var range = ws.Range(row, 1, row, columnCount);
        ApplyThinBorder(range);
        range.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        if (index % 2 == 1) range.Style.Fill.BackgroundColor = ZebraFill;
        for (var c = 3; c <= columnCount; c++)
        {
            if (ws.Cell(row, c).Value.IsText) ws.Cell(row, c).Style.Alignment.WrapText = true;
        }
        ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Row(row).Height = 24;
    }

    private static void ApplyTotalsRowStyle(IXLWorksheet ws, int row, int columnCount)
    {
        var range = ws.Range(row, 1, row, columnCount);
        range.Style.Fill.BackgroundColor = BrandTealLight;
        range.Style.Font.Bold = true;
        range.Style.Font.FontColor = BrandTeal;
        range.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ApplyThinBorder(range);
        ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Row(row).Height = 28;
    }

    private static void FinishSheet(IXLWorksheet ws, int lastRow, int columnCount, double[] widths)
    {
        SetColumnWidths(ws, widths);
        ws.SheetView.FreezeRows(4);
        ws.Range(HeaderRow, 1, Math.Max(HeaderRow + 1, lastRow - 1), columnCount).SetAutoFilter();
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(HeaderRow, HeaderRow);
        ws.PageSetup.SetCenterHorizontally();
        ws.PageSetup.PrintAreas.Add(1, 1, lastRow, columnCount);
        ws.PageSetup.Footer.Right.AddText("Trang &P/&N", XLHFOccurrence.AllPages);
    }

    private static DateOnly EffectiveDate(StockDocument doc) =>
        doc.PostingDate ?? DateOnly.FromDateTime(doc.CreatedAt.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);

    private static string StatusLabel(StockDocumentStatus status) => status switch
    {
        StockDocumentStatus.Posted => "Đã ghi sổ",
        StockDocumentStatus.InTransit => "Đang điều chuyển",
        StockDocumentStatus.Received => "Đã nhận hàng",
        StockDocumentStatus.Cancelled => "Đã hoàn kho nguồn",
        _ => status.ToString()
    };

    private static string PaymentLabel(bool? paid) => paid switch
    {
        true => "Đã thanh toán",
        false => "Chưa thanh toán",
        null => "—"
    };

    private static string PurposeLabel(StockIssuePurpose purpose) => purpose switch
    {
        StockIssuePurpose.Procedure => "Xuất sử dụng",
        StockIssuePurpose.Disposal => "Xuất hủy",
        StockIssuePurpose.Prescription => "Cấp thuốc theo đơn",
        _ => purpose.ToString()
    };

    private static void SetColumnWidths(IXLWorksheet ws, params double[] widths)
    {
        for (var i = 0; i < widths.Length; i++) ws.Column(i + 1).Width = widths[i];
    }

    private static void ApplyThinBorder(IXLRange range)
    {
        range.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.OutsideBorderColor = BorderGrey;
        range.Style.Border.InsideBorderColor = BorderGrey;
    }

    private static byte[] Save(XLWorkbook workbook)
    {
        using var ms = new MemoryStream();
        workbook.SaveAs(ms);
        return ms.ToArray();
    }

    private static IXLWorksheet? FindImportSheet(XLWorkbook workbook, string expectedName)
    {
        IXLWorksheet? first = null;
        for (var i = 1; i <= workbook.Worksheets.Count; i++)
        {
            var sheet = workbook.Worksheets.Worksheet(i);
            first ??= sheet;
            if (string.Equals(sheet.Name.Trim(), expectedName, StringComparison.OrdinalIgnoreCase)) return sheet;
        }
        return first;
    }

    private static (int Row, HeaderMap Map) FindHeaderRow(IXLWorksheet ws)
    {
        var lastRow = Math.Min(10, ws.LastRowUsed()?.RowNumber() ?? 0);
        var lastColumn = ws.LastColumnUsed()?.ColumnNumber() ?? 0;
        var bestScore = 0;
        var bestRow = 0;
        var bestMap = new HeaderMap();
        for (var row = 1; row <= lastRow; row++)
        {
            var map = new HeaderMap();
            var score = 0;
            for (var column = 1; column <= lastColumn; column++)
            {
                var header = NormalizeHeader(ReadCellText(ws.Cell(row, column)));
                if (header.Length > 0 && map.TryAssign(header, column)) score++;
            }
            if (score > bestScore)
            {
                bestScore = score;
                bestRow = row;
                bestMap = map;
            }
        }
        return (bestRow, bestMap);
    }

    private static string NormalizeHeader(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var parts = raw.Replace("*", " ").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return string.Join(" ", parts).ToLowerInvariant();
    }

    private static bool IsDataRowBlank(IXLWorksheet ws, int row, HeaderMap map)
    {
        var columns = new[]
        {
            map.Group, map.PostingDate, map.SupplierName, map.Reference, map.Paid, map.Note,
            map.ItemCode, map.ItemName, map.BatchNumber, map.ExpirationDate, map.Quantity, map.UnitCost, map.Purpose
        };
        foreach (var column in columns)
        {
            if (column is null) continue;
            var cell = ws.Cell(row, column.Value);
            if (!cell.IsEmpty() && ReadCellText(cell).Length > 0) return false;
        }
        return true;
    }

    private static string? ReadOptionalText(IXLWorksheet ws, int row, int? column)
    {
        if (column is null) return null;
        var text = ReadCellText(ws.Cell(row, column.Value)).Trim();
        return text.Length == 0 ? null : text;
    }

    private static string ReadCellText(IXLCell cell)
    {
        if (cell.IsEmpty()) return string.Empty;
        var value = cell.Value;
        if (value.IsBlank) return string.Empty;
        if (value.IsText) return value.GetText().Trim();
        if (value.IsNumber) return value.GetNumber().ToString(CultureInfo.InvariantCulture).Trim();
        if (value.IsBoolean) return value.GetBoolean() ? "TRUE" : "FALSE";
        if (value.IsDateTime) return value.GetDateTime().ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
        return string.Empty;
    }

    private static bool TryReadQuantity(IXLWorksheet ws, int row, int? column, out int quantity)
    {
        quantity = 0;
        if (column is null) return false;
        var cell = ws.Cell(row, column.Value);
        if (cell.IsEmpty()) return false;
        var value = cell.Value;
        if (value.IsNumber)
        {
            var number = value.GetNumber();
            if (number < 1 || number > int.MaxValue || number != Math.Truncate(number)) return false;
            quantity = (int)number;
            return true;
        }
        if (value.IsText)
        {
            var text = value.GetText().Trim();
            return int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out quantity) && quantity >= 1;
        }
        return false;
    }

    private static bool TryReadUnitCost(IXLWorksheet ws, int row, int? column, out decimal unitCost)
    {
        unitCost = 0m;
        if (column is null) return false;
        var cell = ws.Cell(row, column.Value);
        if (cell.IsEmpty()) return false;
        var value = cell.Value;
        if (value.IsNumber)
        {
            var number = (decimal)value.GetNumber();
            if (number < 0 || number > 1_000_000_000_000m) return false;
            unitCost = number;
            return true;
        }
        if (value.IsText)
        {
            var text = value.GetText().Trim();
            if (text.Length == 0) return false;
            if (decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out unitCost) ||
                decimal.TryParse(text, NumberStyles.Number, CultureInfo.GetCultureInfo("vi-VN"), out unitCost))
            {
                return unitCost >= 0 && unitCost <= 1_000_000_000_000m;
            }
        }
        return false;
    }

    private static bool TryReadDate(IXLWorksheet ws, int row, int column, out DateOnly? date)
    {
        date = null;
        var cell = ws.Cell(row, column);
        if (cell.IsEmpty()) return true;
        var value = cell.Value;
        if (value.IsBlank) return true;
        if (value.IsDateTime)
        {
            date = DateOnly.FromDateTime(value.GetDateTime());
            return true;
        }
        if (!value.IsText) return false;
        var text = value.GetText().Trim();
        if (text.Length == 0) return true;
        string[] formats = ["dd/MM/yyyy", "d/M/yyyy", "yyyy-MM-dd", "dd-MM-yyyy", "d-M-yyyy"];
        if (DateTime.TryParseExact(text, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
        {
            date = DateOnly.FromDateTime(parsed);
            return true;
        }
        return false;
    }

    private static bool TryReadPaid(IXLWorksheet ws, int row, int? column, out bool? paid)
    {
        paid = null;
        if (column is null) return true;
        var text = ReadCellText(ws.Cell(row, column.Value)).Trim();
        if (text.Length == 0) return true;
        var normalized = NormalizeWords(text);
        if (normalized is "có" or "co" or "yes" or "true" or "1")
        {
            paid = true;
            return true;
        }
        if (normalized is "không" or "khong" or "no" or "false" or "0")
        {
            paid = false;
            return true;
        }
        return false;
    }

    private static bool TryParsePurpose(string text, out StockIssuePurpose purpose)
    {
        purpose = StockIssuePurpose.Procedure;
        var normalized = NormalizeWords(text);
        if (normalized is "procedure" or "su dung" or "su dung thu thuat" or "xuat su dung")
        {
            purpose = StockIssuePurpose.Procedure;
            return true;
        }
        if (normalized is "disposal" or "huy" or "huy hong" or "xuat huy" or "xuat huy hong")
        {
            purpose = StockIssuePurpose.Disposal;
            return true;
        }
        return false;
    }

    private static string NormalizeWords(string value)
    {
        var normalized = Regex.Replace(
                value.Trim().ToLowerInvariant().Normalize(System.Text.NormalizationForm.FormD),
                @"\p{Mn}", string.Empty)
            .Replace('đ', 'd');
        return string.Join(' ', normalized.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }

    private static string? GroupOrNull(string group) => string.IsNullOrWhiteSpace(group) ? null : group;

    private static Regex GroupRegex() => new(@"^[A-Z0-9][A-Z0-9._-]*$", RegexOptions.Compiled);

    private sealed class HeaderMap
    {
        public int? Group { get; set; }
        public int? PostingDate { get; set; }
        public int? SupplierName { get; set; }
        public int? Reference { get; set; }
        public int? Paid { get; set; }
        public int? Note { get; set; }
        public int? Purpose { get; set; }
        public int? ItemCode { get; set; }
        public int? ItemName { get; set; }
        public int? BatchNumber { get; set; }
        public int? ExpirationDate { get; set; }
        public int? Quantity { get; set; }
        public int? UnitCost { get; set; }

        public bool TryAssign(string header, int column)
        {
            switch (header)
            {
                case "nhóm phiếu" or "mã nhóm phiếu" when Group is null:
                    Group = column; return true;
                case "ngày nhập" or "ngày xuất" or "ngày" when PostingDate is null:
                    PostingDate = column; return true;
                case "nhà cung cấp" when SupplierName is null:
                    SupplierName = column; return true;
                case "số chứng từ" or "tham chiếu" or "số hóa đơn" when Reference is null:
                    Reference = column; return true;
                case "đã thanh toán" or "thanh toán" when Paid is null:
                    Paid = column; return true;
                case "ghi chú" or "lý do" when Note is null:
                    Note = column; return true;
                case "mục đích" or "loại xuất" when Purpose is null:
                    Purpose = column; return true;
                case "mã vật tư" or "mã hàng" when ItemCode is null:
                    ItemCode = column; return true;
                case "tên vật tư" or "tên hàng" when ItemName is null:
                    ItemName = column; return true;
                case "số lô" or "mã lô" or "lô" when BatchNumber is null:
                    BatchNumber = column; return true;
                case "hạn sử dụng" or "hsd" when ExpirationDate is null:
                    ExpirationDate = column; return true;
                case "số lượng" when Quantity is null:
                    Quantity = column; return true;
                case "đơn giá" when UnitCost is null:
                    UnitCost = column; return true;
                default:
                    return false;
            }
        }
    }
}
