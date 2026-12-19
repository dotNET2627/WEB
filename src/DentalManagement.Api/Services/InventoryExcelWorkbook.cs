using System.Globalization;
using ClosedXML.Excel;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Inventory.Items.ListInventoryItems;

namespace DentalManagement.Api.Services;

public sealed record InventoryImportRow(
    int RowNumber,
    string Code,
    string Name,
    string Category,
    string Unit,
    int MinimumStock,
    string? Company,
    string? Description);

public sealed record InventoryImportIssue(int Row, string? Code, string Message);

public sealed record InventoryImportParseResult(
    IReadOnlyList<InventoryImportRow> Rows,
    IReadOnlyList<InventoryImportIssue> Issues,
    int TotalRows);

public static class InventoryExcelWorkbook
{
    public const string SheetItems = "Danh sách vật tư";
    public const string SheetGuide = "Hướng dẫn";
    public const string SheetCatalog = "Danh mục";

    private const int HeaderRow = 4;
    private const int FirstDataRow = 5;
    private const int LastValidationRow = 500;
    private const int MaxImportRows = 1000;

    private const string MinStockErrorMessage = "Tồn tối thiểu phải là số nguyên lớn hơn hoặc bằng 0.";

    private static readonly XLColor BrandTeal = XLColor.FromHtml("#0E6B6B");
    private static readonly XLColor BrandTealLight = XLColor.FromHtml("#E6F2F2");
    private static readonly XLColor BorderGrey = XLColor.FromHtml("#D9DEE3");
    private static readonly XLColor ZebraFill = XLColor.FromHtml("#F6F8F8");
    private static readonly XLColor MutedText = XLColor.FromHtml("#5B6770");
    private static readonly XLColor White = XLColor.FromHtml("#FFFFFF");
    private static readonly XLColor LowStockFill = XLColor.FromHtml("#FFF8E1");
    private static readonly XLColor LowStockText = XLColor.FromHtml("#7A4F01");
    private static readonly XLColor EnoughFill = XLColor.FromHtml("#E8F5E9");
    private static readonly XLColor EnoughText = XLColor.FromHtml("#1B5E20");
    private static readonly XLColor InactiveFill = XLColor.FromHtml("#F3F4F6");
    private static readonly XLColor InactiveText = XLColor.FromHtml("#6B7280");

    private static readonly string[] TemplateHeaders =
    [
        "STT", "Mã vật tư", "Tên vật tư", "Phân loại",
        "Đơn vị tính", "Tồn tối thiểu", "Công ty", "Mô tả"
    ];

    private static readonly string[] ExportHeaders =
    [
        "STT", "Mã vật tư", "Tên vật tư", "Phân loại", "Đơn vị tính",
        "Tồn tối thiểu", "Tồn khả dụng", "Công ty", "Mô tả", "Trạng thái", "Ngày tạo"
    ];

    public static byte[] BuildTemplate()
    {
        using var workbook = new XLWorkbook();
        var itemsSheet = workbook.AddWorksheet(SheetItems);
        var guideSheet = workbook.AddWorksheet(SheetGuide);
        var catalogSheet = workbook.AddWorksheet(SheetCatalog);

        BuildCatalogSheet(catalogSheet);
        BuildGuideSheet(guideSheet);
        BuildTemplateSheet(itemsSheet, catalogSheet);

        catalogSheet.Visibility = XLWorksheetVisibility.Hidden;
        itemsSheet.SetTabActive();
        itemsSheet.SetTabSelected();

        return Save(workbook);
    }

    public static byte[] BuildExport(
        string clinicName,
        IReadOnlyList<InventoryItemDto> items,
        DateTimeOffset generatedAt)
    {
        ArgumentNullException.ThrowIfNull(items);

        var clinicLabel = string.IsNullOrWhiteSpace(clinicName) ? "Phòng khám" : clinicName.Trim();
        var ordered = items
            .OrderBy(i => i.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(i => i.Code, StringComparer.OrdinalIgnoreCase)
            .ToList();

        using var workbook = new XLWorkbook();
        var ws = workbook.AddWorksheet(SheetItems);

        var lastDataRow = HeaderRow + ordered.Count;
        var totalsRow = lastDataRow + 1;
        var lastRow = totalsRow;

        // Title block.
        ws.Cell(1, 1).Value = "DANH SÁCH VẬT TƯ";
        ws.Range(1, 1, 1, 11).Merge();
        ws.Range(1, 1, 1, 11).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, 11).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, 11).Style.Font.Bold = true;
        ws.Range(1, 1, 1, 11).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, 11).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 32;

        ws.Cell(2, 1).Value = clinicLabel;
        ws.Range(2, 1, 2, 11).Merge();
        ws.Range(2, 1, 2, 11).Style.Fill.BackgroundColor = BrandTealLight;
        ws.Range(2, 1, 2, 11).Style.Font.FontColor = BrandTeal;
        ws.Range(2, 1, 2, 11).Style.Font.Bold = true;
        ws.Range(2, 1, 2, 11).Style.Font.FontSize = 12;
        ws.Range(2, 1, 2, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(2, 1, 2, 11).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(2).Height = 22;

        ws.Cell(3, 1).Value = $"Xuất lúc {generatedAt.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)} · {ordered.Count} vật tư";
        ws.Range(3, 1, 3, 11).Merge();
        ws.Range(3, 1, 3, 11).Style.Font.FontColor = MutedText;
        ws.Range(3, 1, 3, 11).Style.Font.Italic = true;
        ws.Range(3, 1, 3, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
        ws.Range(3, 1, 3, 11).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(3).Height = 20;

        // Header row.
        for (var c = 0; c < ExportHeaders.Length; c++)
        {
            ws.Cell(HeaderRow, c + 1).Value = ExportHeaders[c];
        }

        var headerRange = ws.Range(HeaderRow, 1, HeaderRow, 11);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        headerRange.Style.Alignment.WrapText = true;
        ws.Row(HeaderRow).Height = 30;

        // Data rows.
        for (var i = 0; i < ordered.Count; i++)
        {
            var item = ordered[i];
            var row = FirstDataRow + i;
            var status = GetStatus(item);

            ws.Cell(row, 1).Value = i + 1;
            ws.Cell(row, 2).Value = item.Code;
            ws.Cell(row, 3).Value = item.Name;
            ws.Cell(row, 4).Value = item.Category;
            ws.Cell(row, 5).Value = item.Unit;
            ws.Cell(row, 6).Value = item.MinimumStock;
            ws.Cell(row, 7).Value = item.TotalQuantityOnHand;
            ws.Cell(row, 8).Value = item.Company ?? string.Empty;
            ws.Cell(row, 9).Value = item.Description ?? string.Empty;
            ws.Cell(row, 10).Value = status;
            ws.Cell(row, 11).Value = item.CreatedAt.ToOffset(AppointmentSchedule.ClinicOffset).DateTime;
            ws.Cell(row, 11).Style.DateFormat.Format = "dd/MM/yyyy HH:mm";

            var rowRange = ws.Range(row, 1, row, 11);
            ApplyThinBorder(rowRange);
            rowRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            if (i % 2 == 1)
            {
                rowRange.Style.Fill.BackgroundColor = ZebraFill;
            }

            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 3).Style.Alignment.WrapText = true;
            ws.Cell(row, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 7).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 8).Style.Alignment.WrapText = true;
            ws.Cell(row, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 9).Style.Alignment.WrapText = true;
            ws.Cell(row, 10).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Row(row).Height = 26;
        }

        if (ordered.Count > 0)
        {
            // Low stock warning: available <= minimum.
            var lowStockRange = ws.Range(FirstDataRow, 7, lastDataRow, 7);
            var lowStockStyle = lowStockRange.AddConditionalFormat().WhenIsTrue("$G5<=$F5");
            lowStockStyle.Fill.SetBackgroundColor(LowStockFill);
            lowStockStyle.Font.SetFontColor(LowStockText);

            // Status styles.
            var statusRange = ws.Range(FirstDataRow, 10, lastDataRow, 10);
            var inactiveStyle = statusRange.AddConditionalFormat().WhenEquals("Ngừng dùng");
            inactiveStyle.Font.SetItalic();
            inactiveStyle.Font.SetFontColor(InactiveText);
            inactiveStyle.Fill.SetBackgroundColor(InactiveFill);

            var enoughStyle = statusRange.AddConditionalFormat().WhenEquals("Đủ tồn");
            enoughStyle.Font.SetFontColor(EnoughText);
            enoughStyle.Fill.SetBackgroundColor(EnoughFill);

            var lowStatusStyle = statusRange.AddConditionalFormat().WhenEquals("Sắp hết");
            lowStatusStyle.Font.SetFontColor(LowStockText);
            lowStatusStyle.Fill.SetBackgroundColor(LowStockFill);
        }

        // Totals row.
        ws.Cell(totalsRow, 1).Value = "Tổng cộng";
        ws.Range(totalsRow, 1, totalsRow, 3).Merge();
        ws.Cell(totalsRow, 4).Value = "Số vật tư";
        if (ordered.Count > 0)
        {
            ws.Cell(totalsRow, 5).FormulaA1 = $"COUNTA(B{FirstDataRow}:B{lastDataRow})";
            ws.Cell(totalsRow, 6).FormulaA1 = $"SUM(F{FirstDataRow}:F{lastDataRow})";
            ws.Cell(totalsRow, 7).FormulaA1 = $"SUM(G{FirstDataRow}:G{lastDataRow})";
        }
        else
        {
            ws.Cell(totalsRow, 5).Value = 0;
            ws.Cell(totalsRow, 6).Value = 0;
            ws.Cell(totalsRow, 7).Value = 0;
        }

        var totalsRange = ws.Range(totalsRow, 1, totalsRow, 11);
        totalsRange.Style.Fill.BackgroundColor = BrandTealLight;
        totalsRange.Style.Font.Bold = true;
        totalsRange.Style.Font.FontColor = BrandTeal;
        totalsRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ApplyThinBorder(totalsRange);
        ws.Cell(totalsRow, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(totalsRow, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        ws.Cell(totalsRow, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(totalsRow, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(totalsRow, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(totalsRow, 5).Style.NumberFormat.Format = "#,##0";
        ws.Cell(totalsRow, 6).Style.NumberFormat.Format = "#,##0";
        ws.Cell(totalsRow, 7).Style.NumberFormat.Format = "#,##0";
        ws.Row(totalsRow).Height = 28;

        SetColumnWidths(ws, 6, 18, 42, 24, 14, 14, 16, 28, 46, 16, 18);

        ws.SheetView.FreezeRows(4);
        ws.Range(HeaderRow, 1, lastDataRow, 11).SetAutoFilter();

        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(HeaderRow, HeaderRow);
        ws.PageSetup.SetCenterHorizontally();
        ws.PageSetup.PrintAreas.Add(1, 1, lastRow, 11);

        ws.PageSetup.Header.Center.AddText($"DANH SÁCH VẬT TƯ - {clinicLabel}", XLHFOccurrence.AllPages);
        ws.PageSetup.Footer.Left.AddText(clinicLabel, XLHFOccurrence.AllPages);
        ws.PageSetup.Footer.Right.AddText("Trang &P/&N", XLHFOccurrence.AllPages);

        ws.SetTabActive();
        ws.SetTabSelected();

        return Save(workbook);
    }

    public static InventoryImportParseResult ParseImport(Stream xlsx)
    {
        ArgumentNullException.ThrowIfNull(xlsx);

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
            var sheet = FindImportSheet(workbook);
            if (sheet is null)
            {
                throw new InvalidDataException("Tệp Excel không hợp lệ. Tệp không có trang tính dữ liệu.");
            }

            var (headerRowNumber, headerMap) = FindHeaderRow(sheet);
            var missingRequired = new List<string>();
            if (headerMap.Code is null) missingRequired.Add("Mã vật tư");
            if (headerMap.Name is null) missingRequired.Add("Tên vật tư");
            if (headerMap.Category is null) missingRequired.Add("Phân loại");
            if (headerMap.Unit is null) missingRequired.Add("Đơn vị tính");
            if (missingRequired.Count > 0)
            {
                throw new InvalidDataException($"Thiếu cột bắt buộc: {string.Join(", ", missingRequired)}.");
            }

            var lastRow = sheet.LastRowUsed()?.RowNumber() ?? headerRowNumber;
            var dataRows = new List<int>();
            for (var row = headerRowNumber + 1; row <= lastRow; row++)
            {
                if (!IsDataRowBlank(sheet, row, headerMap))
                {
                    dataRows.Add(row);
                    if (dataRows.Count > MaxImportRows)
                    {
                        throw new InvalidDataException("Tệp vượt quá 1.000 dòng dữ liệu.");
                    }
                }
            }

            var rows = new List<InventoryImportRow>();
            var issues = new List<InventoryImportIssue>();
            var seenCodes = new HashSet<string>(StringComparer.Ordinal);

            foreach (var row in dataRows)
            {
                var errors = new List<string>();

                var code = ReadCellText(sheet.Cell(row, headerMap.Code!.Value)).Trim().ToUpperInvariant();
                var name = ReadCellText(sheet.Cell(row, headerMap.Name!.Value)).Trim();
                var category = ReadCellText(sheet.Cell(row, headerMap.Category!.Value)).Trim();
                var unit = ReadCellText(sheet.Cell(row, headerMap.Unit!.Value)).Trim();
                var company = ReadOptionalText(sheet, row, headerMap.Company);
                var description = ReadOptionalText(sheet, row, headerMap.Description);

                if (code.Length == 0)
                {
                    errors.Add("Mã vật tư là bắt buộc.");
                }
                else if (code.Length > 50)
                {
                    errors.Add("Mã vật tư không được vượt quá 50 ký tự.");
                }

                if (name.Length == 0)
                {
                    errors.Add("Tên vật tư là bắt buộc.");
                }
                else if (name.Length > 200)
                {
                    errors.Add("Tên vật tư không được vượt quá 200 ký tự.");
                }

                if (category.Length == 0)
                {
                    errors.Add("Phân loại là bắt buộc.");
                }
                else if (category.Length > 100)
                {
                    errors.Add("Phân loại không được vượt quá 100 ký tự.");
                }

                if (unit.Length == 0)
                {
                    errors.Add("Đơn vị tính là bắt buộc.");
                }
                else if (unit.Length > 50)
                {
                    errors.Add("Đơn vị tính không được vượt quá 50 ký tự.");
                }

                if (company is { Length: > 200 })
                {
                    errors.Add("Công ty không được vượt quá 200 ký tự.");
                }

                if (description is { Length: > 1000 })
                {
                    errors.Add("Mô tả không được vượt quá 1.000 ký tự.");
                }

                var minimumStock = 0;
                if (!TryReadMinimumStock(sheet, row, headerMap.MinStock, out minimumStock))
                {
                    errors.Add(MinStockErrorMessage);
                }

                if (code.Length > 0 && !seenCodes.Add(code))
                {
                    errors.Add($"Mã vật tư '{code}' bị trùng trong tệp.");
                }

                if (errors.Count > 0)
                {
                    issues.Add(new InventoryImportIssue(
                        row,
                        code.Length == 0 ? null : code,
                        string.Join(" ", errors)));
                    continue;
                }

                rows.Add(new InventoryImportRow(
                    row,
                    code,
                    name,
                    category,
                    unit,
                    minimumStock,
                    company,
                    description));
            }

            return new InventoryImportParseResult(rows, issues, dataRows.Count);
        }
    }

    private static void BuildTemplateSheet(IXLWorksheet ws, IXLWorksheet catalog)
    {
        var items = InventoryTemplateCatalog.Items;
        var lastDataRow = HeaderRow + items.Count;

        ws.Cell(1, 1).Value = "DANH MỤC VẬT TƯ NHA KHOA";
        ws.Range(1, 1, 1, 8).Merge();
        ws.Range(1, 1, 1, 8).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, 8).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, 8).Style.Font.Bold = true;
        ws.Range(1, 1, 1, 8).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, 8).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 32;

        ws.Cell(2, 1).Value = "Nhập hoặc sửa trực tiếp các dòng bên dưới. Giữ nguyên tên cột. Xóa các dòng mẫu không dùng.";
        ws.Range(2, 1, 2, 8).Merge();
        ws.Range(2, 1, 2, 8).Style.Font.Italic = true;
        ws.Range(2, 1, 2, 8).Style.Font.FontColor = MutedText;
        ws.Range(2, 1, 2, 8).Style.Alignment.WrapText = true;
        ws.Range(2, 1, 2, 8).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(2).Height = 22;
        ws.Row(3).Height = 8;

        for (var c = 0; c < TemplateHeaders.Length; c++)
        {
            ws.Cell(HeaderRow, c + 1).Value = TemplateHeaders[c];
        }

        var headerRange = ws.Range(HeaderRow, 1, HeaderRow, 8);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        headerRange.Style.Alignment.WrapText = true;
        ApplyThinBorder(headerRange);
        ws.Row(HeaderRow).Height = 28;

        for (var i = 0; i < items.Count; i++)
        {
            var item = items[i];
            var row = FirstDataRow + i;

            ws.Cell(row, 1).Value = i + 1;
            ws.Cell(row, 2).Value = item.Code;
            ws.Cell(row, 3).Value = item.Name;
            ws.Cell(row, 4).Value = item.Category;
            ws.Cell(row, 5).Value = item.Unit;
            ws.Cell(row, 6).Value = item.MinimumStock;
            ws.Cell(row, 7).Value = item.Company ?? string.Empty;
            ws.Cell(row, 8).Value = item.Description ?? string.Empty;

            var rowRange = ws.Range(row, 1, row, 8);
            ApplyThinBorder(rowRange);
            rowRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            if (i % 2 == 1)
            {
                rowRange.Style.Fill.BackgroundColor = ZebraFill;
            }

            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 3).Style.Alignment.WrapText = true;
            ws.Cell(row, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.NumberFormat.Format = "0";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 7).Style.Alignment.WrapText = true;
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 8).Style.Alignment.WrapText = true;
            ws.Row(row).Height = 28;
        }

        SetColumnWidths(ws, 6, 18, 42, 24, 14, 14, 28, 50);
        ws.SheetView.FreezeRows(4);
        ws.Range(HeaderRow, 1, lastDataRow, 8).SetAutoFilter();

        // Category dropdown.
        var categoryRange = catalog.Range(2, 1, 1 + InventoryTemplateCatalog.Categories.Count, 1);
        var categoryValidation = ws.Range(FirstDataRow, 4, LastValidationRow, 4).CreateDataValidation();
        categoryValidation.List(categoryRange);
        categoryValidation.IgnoreBlanks = true;
        categoryValidation.ErrorTitle = "Phân loại không hợp lệ";
        categoryValidation.ErrorMessage = "Vui lòng chọn Phân loại trong danh sách.";
        categoryValidation.ShowErrorMessage = true;
        categoryValidation.ErrorStyle = XLErrorStyle.Stop;

        // Unit dropdown.
        var unitRange = catalog.Range(2, 2, 1 + InventoryTemplateCatalog.Units.Count, 2);
        var unitValidation = ws.Range(FirstDataRow, 5, LastValidationRow, 5).CreateDataValidation();
        unitValidation.List(unitRange);
        unitValidation.IgnoreBlanks = true;
        unitValidation.ErrorTitle = "Đơn vị tính không hợp lệ";
        unitValidation.ErrorMessage = "Vui lòng chọn Đơn vị tính trong danh sách.";
        unitValidation.ShowErrorMessage = true;
        unitValidation.ErrorStyle = XLErrorStyle.Stop;

        // Minimum stock: whole number >= 0.
        var minStockValidation = ws.Range(FirstDataRow, 6, LastValidationRow, 6).CreateDataValidation();
        minStockValidation.WholeNumber.EqualOrGreaterThan(0);
        minStockValidation.IgnoreBlanks = true;
        minStockValidation.ErrorTitle = "Tồn tối thiểu không hợp lệ";
        minStockValidation.ErrorMessage = "Tồn tối thiểu phải là số nguyên lớn hơn hoặc bằng 0.";
        minStockValidation.ShowErrorMessage = true;
        minStockValidation.ErrorStyle = XLErrorStyle.Stop;

        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(HeaderRow, HeaderRow);
        ws.PageSetup.SetCenterHorizontally();
        ws.PageSetup.PrintAreas.Add(1, 1, lastDataRow, 8);
        ws.PageSetup.Header.Center.AddText("DANH MỤC VẬT TƯ NHA KHOA", XLHFOccurrence.AllPages);
        ws.PageSetup.Footer.Right.AddText("Trang &P/&N", XLHFOccurrence.AllPages);
    }

    private static void BuildGuideSheet(IXLWorksheet ws)
    {
        ws.Cell(1, 1).Value = "HƯỚNG DẪN SỬ DỤNG FILE MẪU";
        ws.Range(1, 1, 1, 4).Merge();
        ws.Range(1, 1, 1, 4).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, 4).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, 4).Style.Font.Bold = true;
        ws.Range(1, 1, 1, 4).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, 4).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 32;

        ws.Cell(2, 1).Value = "Thực hiện theo 4 bước dưới đây để chuẩn bị và nhập danh mục vật tư.";
        ws.Range(2, 1, 2, 4).Merge();
        ws.Range(2, 1, 2, 4).Style.Font.Italic = true;
        ws.Range(2, 1, 2, 4).Style.Font.FontColor = MutedText;
        ws.Range(2, 1, 2, 4).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(2).Height = 22;

        var steps = new[]
        {
            "1. Tải file mẫu và mở bằng Microsoft Excel hoặc LibreOffice Calc.",
            "2. Nhập hoặc sửa các dòng vật tư bắt đầu từ dòng 5; giữ nguyên tên cột ở dòng 4.",
            "3. Chọn Phân loại và Đơn vị tính từ danh sách gợi ý; nhập Tồn tối thiểu là số nguyên ≥ 0.",
            "4. Lưu tệp định dạng .xlsx và chọn Nhập Excel tại màn hình Vật tư."
        };
        for (var i = 0; i < steps.Length; i++)
        {
            var row = 4 + i;
            ws.Cell(row, 1).Value = steps[i];
            ws.Range(row, 1, row, 4).Merge();
            ws.Range(row, 1, row, 4).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ws.Range(row, 1, row, 4).Style.Alignment.WrapText = true;
            ws.Row(row).Height = 20;
        }

        var tableHeaderRow = 9;
        var guideHeaders = new[] { "Tên cột", "Bắt buộc", "Kiểu", "Ghi chú" };
        for (var c = 0; c < guideHeaders.Length; c++)
        {
            ws.Cell(tableHeaderRow, c + 1).Value = guideHeaders[c];
        }

        var guideHeaderRange = ws.Range(tableHeaderRow, 1, tableHeaderRow, 4);
        guideHeaderRange.Style.Fill.BackgroundColor = BrandTeal;
        guideHeaderRange.Style.Font.FontColor = White;
        guideHeaderRange.Style.Font.Bold = true;
        guideHeaderRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        guideHeaderRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        guideHeaderRange.Style.Alignment.WrapText = true;
        ApplyThinBorder(guideHeaderRange);
        ws.Row(tableHeaderRow).Height = 24;

        var columns = new (string Name, string Required, string Type, string Note)[]
        {
            ("STT", "Không", "Số thứ tự", "Không bắt buộc; bỏ qua khi nhập."),
            ("Mã vật tư", "Có", "Văn bản, tối đa 50 ký tự", "Tự động viết hoa và cắt khoảng trắng; không trùng trong tệp hoặc phòng khám."),
            ("Tên vật tư", "Có", "Văn bản, tối đa 200 ký tự", "Tên vật tư hiển thị trong danh mục kho."),
            ("Phân loại", "Có", "Văn bản, tối đa 100 ký tự", "Chọn từ danh sách gợi ý hoặc nhập nhóm phù hợp."),
            ("Đơn vị tính", "Có", "Văn bản, tối đa 50 ký tự", "Chọn từ danh sách gợi ý như Hộp, Chai, Tuýp, Cái."),
            ("Tồn tối thiểu", "Không", "Số nguyên ≥ 0", "Để trống sẽ mặc định bằng 0."),
            ("Công ty", "Không", "Văn bản, tối đa 200 ký tự", "Nhà sản xuất hoặc nhà cung cấp gợi ý."),
            ("Mô tả", "Không", "Văn bản, tối đa 1.000 ký tự", "Mô tả ngắn công dụng, quy cách đóng gói.")
        };

        for (var i = 0; i < columns.Length; i++)
        {
            var row = tableHeaderRow + 1 + i;
            ws.Cell(row, 1).Value = columns[i].Name;
            ws.Cell(row, 2).Value = columns[i].Required;
            ws.Cell(row, 3).Value = columns[i].Type;
            ws.Cell(row, 4).Value = columns[i].Note;

            var rowRange = ws.Range(row, 1, row, 4);
            ApplyThinBorder(rowRange);
            rowRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            rowRange.Style.Alignment.WrapText = true;
            if (i % 2 == 1)
            {
                rowRange.Style.Fill.BackgroundColor = ZebraFill;
            }

            ws.Cell(row, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 2).Style.Font.Bold = true;
            ws.Cell(row, 2).Style.Font.FontColor = columns[i].Required == "Có" ? BrandTeal : MutedText;
            ws.Row(row).Height = 24;
        }

        var notesRow = tableHeaderRow + columns.Length + 2;
        ws.Cell(notesRow, 1).Value = "Lưu ý quan trọng";
        ws.Range(notesRow, 1, notesRow, 4).Style.Font.Bold = true;
        ws.Range(notesRow, 1, notesRow, 4).Style.Font.FontColor = BrandTeal;
        ws.Range(notesRow, 1, notesRow, 4).Style.Font.FontSize = 12;

        var notes = new[]
        {
            "• Chỉ nhập tệp định dạng .xlsx, dung lượng tối đa 5 MB.",
            "• Tối đa 1.000 dòng dữ liệu (không tính dòng tiêu đề và dòng trống).",
            "• Mã vật tư tự động viết hoa và cắt khoảng trắng; mã trùng trong tệp hoặc đã tồn tại sẽ báo lỗi và bỏ qua dòng.",
            "• Dòng trống được bỏ qua; dòng lỗi không tạo vật tư, các dòng hợp lệ khác vẫn được nhập."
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

        SetColumnWidths(ws, 24, 14, 28, 70);
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetCenterHorizontally();
    }

    private static void BuildCatalogSheet(IXLWorksheet ws)
    {
        ws.Cell(1, 1).Value = "Phân loại";
        ws.Cell(1, 2).Value = "Đơn vị tính";

        for (var i = 0; i < InventoryTemplateCatalog.Categories.Count; i++)
        {
            ws.Cell(i + 2, 1).Value = InventoryTemplateCatalog.Categories[i];
        }

        for (var i = 0; i < InventoryTemplateCatalog.Units.Count; i++)
        {
            ws.Cell(i + 2, 2).Value = InventoryTemplateCatalog.Units[i];
        }

        var maxRows = 1 + Math.Max(InventoryTemplateCatalog.Categories.Count, InventoryTemplateCatalog.Units.Count);
        var headerRange = ws.Range(1, 1, 1, 2);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ApplyThinBorder(ws.Range(1, 1, maxRows, 2));
        ws.Column(1).Width = 32;
        ws.Column(2).Width = 16;
    }

    private static void SetColumnWidths(IXLWorksheet ws, params double[] widths)
    {
        for (var i = 0; i < widths.Length; i++)
        {
            ws.Column(i + 1).Width = widths[i];
        }
    }

    private static void ApplyThinBorder(IXLRange range)
    {
        range.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.OutsideBorderColor = BorderGrey;
        range.Style.Border.InsideBorderColor = BorderGrey;
    }

    private static string GetStatus(InventoryItemDto item)
    {
        if (!item.IsActive)
        {
            return "Ngừng dùng";
        }

        return item.IsLowStock || item.TotalQuantityOnHand <= item.MinimumStock
            ? "Sắp hết"
            : "Đủ tồn";
    }

    private static byte[] Save(XLWorkbook workbook)
    {
        using var ms = new MemoryStream();
        workbook.SaveAs(ms);
        return ms.ToArray();
    }

    private static IXLWorksheet? FindImportSheet(XLWorkbook workbook)
    {
        IXLWorksheet? first = null;
        for (var i = 1; i <= workbook.Worksheets.Count; i++)
        {
            var sheet = workbook.Worksheets.Worksheet(i);
            first ??= sheet;
            if (string.Equals(sheet.Name.Trim(), SheetItems, StringComparison.OrdinalIgnoreCase))
            {
                return sheet;
            }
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
                if (header.Length > 0 && map.TryAssign(header, column))
                {
                    score++;
                }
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
        if (string.IsNullOrWhiteSpace(raw))
        {
            return string.Empty;
        }

        var parts = raw.Replace("*", " ").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return string.Join(" ", parts).ToLowerInvariant();
    }

    private static bool IsDataRowBlank(IXLWorksheet ws, int row, HeaderMap map)
    {
        var columns = new[]
        {
            map.Code, map.Name, map.Category, map.Unit, map.MinStock, map.Company, map.Description
        };

        foreach (var column in columns)
        {
            if (column is null)
            {
                continue;
            }

            var cell = ws.Cell(row, column.Value);
            if (!cell.IsEmpty() && ReadCellText(cell).Length > 0)
            {
                return false;
            }
        }

        return true;
    }

    private static string? ReadOptionalText(IXLWorksheet ws, int row, int? column)
    {
        if (column is null)
        {
            return null;
        }

        var text = ReadCellText(ws.Cell(row, column.Value)).Trim();
        return text.Length == 0 ? null : text;
    }

    private static bool TryReadMinimumStock(IXLWorksheet ws, int row, int? column, out int minimumStock)
    {
        minimumStock = 0;
        if (column is null)
        {
            return true;
        }

        var cell = ws.Cell(row, column.Value);
        if (cell.IsEmpty())
        {
            return true;
        }

        var value = cell.Value;
        if (value.IsBlank)
        {
            return true;
        }

        if (value.IsNumber)
        {
            var number = value.GetNumber();
            if (number < 0 || number != Math.Truncate(number) || number > int.MaxValue)
            {
                return false;
            }

            minimumStock = (int)number;
            return true;
        }

        if (value.IsText)
        {
            var text = value.GetText().Trim();
            if (text.Length == 0)
            {
                return true;
            }

            return int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out minimumStock)
                   && minimumStock >= 0;
        }

        return false;
    }

    private static string ReadCellText(IXLCell cell)
    {
        if (cell.IsEmpty())
        {
            return string.Empty;
        }

        var value = cell.Value;
        if (value.IsBlank)
        {
            return string.Empty;
        }

        if (value.IsText)
        {
            return value.GetText().Trim();
        }

        if (value.IsNumber)
        {
            return value.GetNumber().ToString(CultureInfo.InvariantCulture).Trim();
        }

        if (value.IsBoolean)
        {
            return value.GetBoolean() ? "TRUE" : "FALSE";
        }

        if (value.IsDateTime)
        {
            return value.GetDateTime().ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
        }

        if (value.IsError)
        {
            return string.Empty;
        }

        return string.Empty;
    }

    private sealed class HeaderMap
    {
        public int? Code { get; set; }
        public int? Name { get; set; }
        public int? Category { get; set; }
        public int? Unit { get; set; }
        public int? MinStock { get; set; }
        public int? Company { get; set; }
        public int? Description { get; set; }

        public bool TryAssign(string normalizedHeader, int column)
        {
            switch (normalizedHeader)
            {
                case "mã vật tư" when Code is null:
                    Code = column;
                    return true;
                case "tên vật tư" when Name is null:
                    Name = column;
                    return true;
                case "phân loại" when Category is null:
                    Category = column;
                    return true;
                case "đơn vị tính" when Unit is null:
                    Unit = column;
                    return true;
                case "tồn tối thiểu" when MinStock is null:
                    MinStock = column;
                    return true;
                case "công ty" when Company is null:
                    Company = column;
                    return true;
                case "mô tả" when Description is null:
                    Description = column;
                    return true;
                default:
                    return false;
            }
        }
    }
}
