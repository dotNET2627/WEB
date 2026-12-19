using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using ClosedXML.Excel;
using DentalManagement.Application.Appointments;

namespace DentalManagement.Api.Services;

public sealed record MedicineExportRow(
    string Code,
    string Name,
    string Category,
    string Unit,
    string Route,
    string? Instructions,
    string? DescriptionHtml,
    DateTimeOffset CreatedAt);

public sealed record MedicineImportRow(
    int RowNumber,
    string Code,
    string Name,
    string Category,
    string Unit,
    string Route,
    string? Instructions,
    string? Description);

public sealed record MedicineImportIssue(int Row, string? Code, string Message);

public sealed record MedicineImportParseResult(
    IReadOnlyList<MedicineImportRow> Rows,
    IReadOnlyList<MedicineImportIssue> Issues,
    int TotalRows);

public static class MedicineExcelWorkbook
{
    public const string SheetItems = "Danh sách thuốc";
    public const string SheetGuide = "Hướng dẫn";
    public const string SheetCatalog = "Danh mục";
    public const int MaxImportRows = 1000;

    private const int HeaderRow = 4;
    private const int FirstDataRow = 5;
    private const int LastValidationRow = 500;

    private static readonly XLColor BrandTeal = XLColor.FromHtml("#0E6B6B");
    private static readonly XLColor BrandTealLight = XLColor.FromHtml("#E6F2F2");
    private static readonly XLColor BorderGrey = XLColor.FromHtml("#D9DEE3");
    private static readonly XLColor ZebraFill = XLColor.FromHtml("#F6F8F8");
    private static readonly XLColor MutedText = XLColor.FromHtml("#5B6770");
    private static readonly XLColor White = XLColor.FromHtml("#FFFFFF");

    private static readonly string[] TemplateHeaders =
    [
        "STT", "Mã thuốc", "Tên thuốc", "Danh mục", "Đơn vị", "Cách dùng", "Cách sử dụng", "Mô tả"
    ];

    private static readonly string[] ExportHeaders =
    [
        "STT", "Mã thuốc", "Tên thuốc", "Danh mục", "Đơn vị", "Cách dùng", "Cách sử dụng", "Mô tả", "Ngày tạo"
    ];

    public static byte[] BuildTemplate()
    {
        using var workbook = new XLWorkbook();
        var ws = workbook.AddWorksheet(SheetItems);
        var guide = workbook.AddWorksheet(SheetGuide);
        var catalog = workbook.AddWorksheet(SheetCatalog);

        BuildTemplateSheet(ws, catalog);
        BuildGuideSheet(guide);
        BuildCatalogSheet(catalog);
        catalog.Visibility = XLWorksheetVisibility.Hidden;

        ws.SetTabActive();
        ws.SetTabSelected();

        return Save(workbook);
    }

    public static byte[] BuildExport(
        string clinicName,
        IReadOnlyList<MedicineExportRow> medicines,
        DateTimeOffset generatedAt)
    {
        ArgumentNullException.ThrowIfNull(medicines);

        var clinicLabel = string.IsNullOrWhiteSpace(clinicName) ? "Phòng khám" : clinicName.Trim();
        var ordered = medicines
            .OrderBy(m => m.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(m => m.Code, StringComparer.OrdinalIgnoreCase)
            .ToList();

        using var workbook = new XLWorkbook();
        var ws = workbook.AddWorksheet(SheetItems);

        var lastDataRow = HeaderRow + ordered.Count;
        var totalsRow = lastDataRow + 1;
        var lastRow = totalsRow;

        ws.Cell(1, 1).Value = "DANH MỤC THUỐC";
        ws.Range(1, 1, 1, 9).Merge();
        ws.Range(1, 1, 1, 9).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, 9).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, 9).Style.Font.Bold = true;
        ws.Range(1, 1, 1, 9).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, 9).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 32;

        ws.Cell(2, 1).Value = clinicLabel;
        ws.Range(2, 1, 2, 9).Merge();
        ws.Range(2, 1, 2, 9).Style.Fill.BackgroundColor = BrandTealLight;
        ws.Range(2, 1, 2, 9).Style.Font.FontColor = BrandTeal;
        ws.Range(2, 1, 2, 9).Style.Font.Bold = true;
        ws.Range(2, 1, 2, 9).Style.Font.FontSize = 12;
        ws.Range(2, 1, 2, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(2, 1, 2, 9).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(2).Height = 22;

        ws.Cell(3, 1).Value = $"Xuất lúc {generatedAt.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)} · {ordered.Count} thuốc";
        ws.Range(3, 1, 3, 9).Merge();
        ws.Range(3, 1, 3, 9).Style.Font.FontColor = MutedText;
        ws.Range(3, 1, 3, 9).Style.Font.Italic = true;
        ws.Range(3, 1, 3, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
        ws.Range(3, 1, 3, 9).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(3).Height = 20;

        for (var c = 0; c < ExportHeaders.Length; c++)
        {
            ws.Cell(HeaderRow, c + 1).Value = ExportHeaders[c];
        }

        var headerRange = ws.Range(HeaderRow, 1, HeaderRow, 9);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        headerRange.Style.Alignment.WrapText = true;
        ApplyThinBorder(headerRange);
        ws.Row(HeaderRow).Height = 30;

        for (var i = 0; i < ordered.Count; i++)
        {
            var medicine = ordered[i];
            var row = FirstDataRow + i;

            ws.Cell(row, 1).Value = i + 1;
            ws.Cell(row, 2).Value = medicine.Code;
            ws.Cell(row, 3).Value = medicine.Name;
            ws.Cell(row, 4).Value = medicine.Category;
            ws.Cell(row, 5).Value = medicine.Unit;
            ws.Cell(row, 6).Value = medicine.Route;
            ws.Cell(row, 7).Value = medicine.Instructions ?? string.Empty;
            ws.Cell(row, 8).Value = HtmlToPlainText(medicine.DescriptionHtml);
            ws.Cell(row, 9).Value = medicine.CreatedAt.ToOffset(AppointmentSchedule.ClinicOffset).DateTime;
            ws.Cell(row, 9).Style.DateFormat.Format = "dd/MM/yyyy HH:mm";

            var rowRange = ws.Range(row, 1, row, 9);
            ApplyThinBorder(rowRange);
            rowRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            if (i % 2 == 1)
            {
                rowRange.Style.Fill.BackgroundColor = ZebraFill;
            }

            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).Style.Alignment.WrapText = true;
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 7).Style.Alignment.WrapText = true;
            ws.Cell(row, 8).Style.Alignment.WrapText = true;
            ws.Cell(row, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Row(row).Height = 26;
        }

        ws.Cell(totalsRow, 1).Value = "Tổng cộng";
        ws.Range(totalsRow, 1, totalsRow, 3).Merge();
        ws.Cell(totalsRow, 4).Value = "Số thuốc";
        if (ordered.Count > 0)
        {
            ws.Cell(totalsRow, 5).FormulaA1 = $"COUNTA(B{FirstDataRow}:B{lastDataRow})";
        }
        else
        {
            ws.Cell(totalsRow, 5).Value = 0;
        }

        var totalsRange = ws.Range(totalsRow, 1, totalsRow, 9);
        totalsRange.Style.Fill.BackgroundColor = BrandTealLight;
        totalsRange.Style.Font.Bold = true;
        totalsRange.Style.Font.FontColor = BrandTeal;
        totalsRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ApplyThinBorder(totalsRange);
        ws.Cell(totalsRow, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(totalsRow, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        ws.Cell(totalsRow, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Cell(totalsRow, 5).Style.NumberFormat.Format = "#,##0";
        ws.Row(totalsRow).Height = 28;

        SetColumnWidths(ws, 6, 16, 40, 22, 12, 16, 34, 48, 18);

        ws.SheetView.FreezeRows(4);
        ws.Range(HeaderRow, 1, lastDataRow, 9).SetAutoFilter();

        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(HeaderRow, HeaderRow);
        ws.PageSetup.SetCenterHorizontally();
        ws.PageSetup.PrintAreas.Add(1, 1, lastRow, 9);

        ws.PageSetup.Header.Center.AddText($"DANH MỤC THUỐC - {clinicLabel}", XLHFOccurrence.AllPages);
        ws.PageSetup.Footer.Left.AddText(clinicLabel, XLHFOccurrence.AllPages);
        ws.PageSetup.Footer.Right.AddText("Trang &P/&N", XLHFOccurrence.AllPages);

        ws.SetTabActive();
        ws.SetTabSelected();

        return Save(workbook);
    }

    public static MedicineImportParseResult ParseImport(Stream xlsx)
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
            if (headerMap.Name is null) missingRequired.Add("Tên thuốc");
            if (headerMap.Category is null) missingRequired.Add("Danh mục");
            if (headerMap.Unit is null) missingRequired.Add("Đơn vị");
            if (headerMap.Route is null) missingRequired.Add("Cách dùng");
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

            var rows = new List<MedicineImportRow>();
            var issues = new List<MedicineImportIssue>();
            var seenCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (var row in dataRows)
            {
                var errors = new List<string>();

                var code = ReadCellText(sheet.Cell(row, headerMap.Code!.Value)).Trim().ToUpperInvariant();
                var name = ReadCellText(sheet.Cell(row, headerMap.Name!.Value)).Trim();
                var category = ReadCellText(sheet.Cell(row, headerMap.Category!.Value)).Trim();
                var unit = ReadCellText(sheet.Cell(row, headerMap.Unit!.Value)).Trim();
                var route = ReadCellText(sheet.Cell(row, headerMap.Route!.Value)).Trim();
                var instructions = ReadOptionalText(sheet, row, headerMap.Instructions);
                var description = ReadOptionalText(sheet, row, headerMap.Description);

                if (code.Length > 50)
                {
                    errors.Add("Mã thuốc không được vượt quá 50 ký tự.");
                }
                else if (code.Length > 0 && !CodeRegex().IsMatch(code))
                {
                    errors.Add("Mã thuốc chỉ gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.");
                }

                if (name.Length == 0)
                {
                    errors.Add("Tên thuốc là bắt buộc.");
                }
                else if (name.Length > 200)
                {
                    errors.Add("Tên thuốc không được vượt quá 200 ký tự.");
                }

                if (category.Length == 0)
                {
                    errors.Add("Danh mục là bắt buộc.");
                }
                else if (category.Length > 100)
                {
                    errors.Add("Danh mục không được vượt quá 100 ký tự.");
                }

                if (unit.Length == 0)
                {
                    errors.Add("Đơn vị là bắt buộc.");
                }
                else if (unit.Length > 50)
                {
                    errors.Add("Đơn vị không được vượt quá 50 ký tự.");
                }

                if (route.Length == 0)
                {
                    errors.Add("Cách dùng là bắt buộc.");
                }
                else if (route.Length > 100)
                {
                    errors.Add("Cách dùng không được vượt quá 100 ký tự.");
                }

                if (instructions is { Length: > 2000 })
                {
                    errors.Add("Cách sử dụng không được vượt quá 2.000 ký tự.");
                }

                if (description is { Length: > 30000 })
                {
                    errors.Add("Mô tả không được vượt quá 30.000 ký tự.");
                }

                if (code.Length > 0 && !seenCodes.Add(code))
                {
                    errors.Add($"Mã thuốc '{code}' bị trùng trong tệp.");
                }

                if (errors.Count > 0)
                {
                    issues.Add(new MedicineImportIssue(row, code.Length == 0 ? null : code, string.Join(" ", errors)));
                    continue;
                }

                rows.Add(new MedicineImportRow(row, code, name, category, unit, route, instructions, description));
            }

            return new MedicineImportParseResult(rows, issues, dataRows.Count);
        }
    }

    public static string? HtmlFromPlainText(string? plainText)
    {
        if (string.IsNullOrWhiteSpace(plainText))
        {
            return null;
        }

        var lines = plainText.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        var paragraphs = lines
            .Select(line => line.Trim())
            .Where(line => line.Length > 0)
            .Select(line => $"<p>{EscapeHtml(line)}</p>");
        var html = string.Join(string.Empty, paragraphs);
        return html.Length == 0 ? null : html;
    }

    public static string HtmlToPlainText(string? html)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return string.Empty;
        }

        var text = Regex.Replace(html, @"<\s*br\s*/?\s*>", "\n", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"</\s*(p|div|li|h[1-6]|blockquote)\s*>", "\n", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"<[^>]+>", string.Empty);
        text = WebUtility.HtmlDecode(text).Replace('\u00A0', ' ');

        var lines = text
            .Replace("\r\n", "\n")
            .Replace('\r', '\n')
            .Split('\n')
            .Select(line => Regex.Replace(line, @"[ \t]+", " ").Trim())
            .Where(line => line.Length > 0);

        return string.Join("\n", lines);
    }

    private static string EscapeHtml(string text) =>
        text.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");

    private static void BuildTemplateSheet(IXLWorksheet ws, IXLWorksheet catalog)
    {
        var items = MedicineTemplateCatalog.Items;
        var lastDataRow = HeaderRow + items.Count;

        ws.Cell(1, 1).Value = "DANH MỤC THUỐC NHA KHOA";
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
            ws.Cell(row, 6).Value = item.Route;
            ws.Cell(row, 7).Value = item.Instructions ?? string.Empty;
            ws.Cell(row, 8).Value = item.Description ?? string.Empty;

            var rowRange = ws.Range(row, 1, row, 8);
            ApplyThinBorder(rowRange);
            rowRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            if (i % 2 == 1)
            {
                rowRange.Style.Fill.BackgroundColor = ZebraFill;
            }

            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).Style.Alignment.WrapText = true;
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 7).Style.Alignment.WrapText = true;
            ws.Cell(row, 8).Style.Alignment.WrapText = true;
            ws.Row(row).Height = 28;
        }

        SetColumnWidths(ws, 6, 16, 40, 22, 12, 16, 34, 48);
        ws.SheetView.FreezeRows(4);
        ws.Range(HeaderRow, 1, lastDataRow, 8).SetAutoFilter();

        var categoryRange = catalog.Range(2, 1, 1 + MedicineTemplateCatalog.Categories.Count, 1);
        var categoryValidation = ws.Range(FirstDataRow, 4, LastValidationRow, 4).CreateDataValidation();
        categoryValidation.List(categoryRange);
        categoryValidation.IgnoreBlanks = true;
        categoryValidation.ErrorTitle = "Danh mục không hợp lệ";
        categoryValidation.ErrorMessage = "Vui lòng chọn Danh mục trong danh sách.";
        categoryValidation.ShowErrorMessage = true;
        categoryValidation.ErrorStyle = XLErrorStyle.Stop;

        var unitRange = catalog.Range(2, 2, 1 + MedicineTemplateCatalog.Units.Count, 2);
        var unitValidation = ws.Range(FirstDataRow, 5, LastValidationRow, 5).CreateDataValidation();
        unitValidation.List(unitRange);
        unitValidation.IgnoreBlanks = true;
        unitValidation.ErrorTitle = "Đơn vị không hợp lệ";
        unitValidation.ErrorMessage = "Vui lòng chọn Đơn vị trong danh sách.";
        unitValidation.ShowErrorMessage = true;
        unitValidation.ErrorStyle = XLErrorStyle.Stop;

        var routeRange = catalog.Range(2, 3, 1 + MedicineTemplateCatalog.Routes.Count, 3);
        var routeValidation = ws.Range(FirstDataRow, 6, LastValidationRow, 6).CreateDataValidation();
        routeValidation.List(routeRange);
        routeValidation.IgnoreBlanks = true;
        routeValidation.ErrorTitle = "Cách dùng không hợp lệ";
        routeValidation.ErrorMessage = "Vui lòng chọn Cách dùng trong danh sách.";
        routeValidation.ShowErrorMessage = true;
        routeValidation.ErrorStyle = XLErrorStyle.Stop;

        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(HeaderRow, HeaderRow);
        ws.PageSetup.SetCenterHorizontally();
        ws.PageSetup.PrintAreas.Add(1, 1, lastDataRow, 8);
        ws.PageSetup.Header.Center.AddText("DANH MỤC THUỐC NHA KHOA", XLHFOccurrence.AllPages);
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

        ws.Cell(2, 1).Value = "Thực hiện theo 4 bước dưới đây để chuẩn bị và nhập danh mục thuốc.";
        ws.Range(2, 1, 2, 4).Merge();
        ws.Range(2, 1, 2, 4).Style.Font.Italic = true;
        ws.Range(2, 1, 2, 4).Style.Font.FontColor = MutedText;
        ws.Range(2, 1, 2, 4).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(2).Height = 22;

        var steps = new[]
        {
            "1. Tải file mẫu và mở bằng Microsoft Excel hoặc LibreOffice Calc.",
            "2. Nhập hoặc sửa các dòng thuốc bắt đầu từ dòng 5; giữ nguyên tên cột ở dòng 4.",
            "3. Chọn Danh mục, Đơn vị và Cách dùng từ danh sách gợi ý; điền Cách sử dụng và Mô tả nếu có.",
            "4. Lưu tệp định dạng .xlsx và chọn Nhập Excel tại màn hình Quản lý thuốc."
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
            ("Mã thuốc", "Không", "Văn bản, tối đa 50 ký tự", "Để trống để tự sinh mã; mã đã có sẽ cập nhật thuốc theo mã."),
            ("Tên thuốc", "Có", "Văn bản, tối đa 200 ký tự", "Tên thuốc hiển thị trong danh mục; không trùng với thuốc khác."),
            ("Danh mục", "Có", "Văn bản, tối đa 100 ký tự", "Chọn từ danh sách gợi ý như Kháng sinh, Giảm đau, Gây tê."),
            ("Đơn vị", "Có", "Văn bản, tối đa 50 ký tự", "Chọn từ danh sách gợi ý như Viên, Chai, Tuýp, Ống."),
            ("Cách dùng", "Có", "Văn bản, tối đa 100 ký tự", "Chọn Uống, Bôi, Súc miệng, Ngậm, Xịt, Tiêm, Dùng ngoài."),
            ("Cách sử dụng", "Không", "Văn bản, tối đa 2.000 ký tự", "Hướng dẫn chung khi dùng thuốc."),
            ("Mô tả", "Không", "Văn bản, tối đa 30.000 ký tự", "Mô tả ngắn công dụng, quy cách; chỉ nhập văn bản thuần.")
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
            "• Mã thuốc đã tồn tại sẽ cập nhật thuốc theo mã; mã trống sẽ tự sinh mã mới.",
            "• Trùng mã trong tệp (dòng sau) hoặc trùng tên với thuốc khác sẽ báo lỗi và bỏ qua dòng.",
            "• Dòng trống được bỏ qua; dòng lỗi không ghi dữ liệu, các dòng hợp lệ khác vẫn được nhập."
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

        SetColumnWidths(ws, 24, 14, 30, 72);
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = XLPaperSize.A4Paper;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetCenterHorizontally();
    }

    private static void BuildCatalogSheet(IXLWorksheet ws)
    {
        ws.Cell(1, 1).Value = "Danh mục";
        ws.Cell(1, 2).Value = "Đơn vị";
        ws.Cell(1, 3).Value = "Cách dùng";

        for (var i = 0; i < MedicineTemplateCatalog.Categories.Count; i++)
        {
            ws.Cell(i + 2, 1).Value = MedicineTemplateCatalog.Categories[i];
        }

        for (var i = 0; i < MedicineTemplateCatalog.Units.Count; i++)
        {
            ws.Cell(i + 2, 2).Value = MedicineTemplateCatalog.Units[i];
        }

        for (var i = 0; i < MedicineTemplateCatalog.Routes.Count; i++)
        {
            ws.Cell(i + 2, 3).Value = MedicineTemplateCatalog.Routes[i];
        }

        var maxRows = 1 + Math.Max(MedicineTemplateCatalog.Categories.Count,
            Math.Max(MedicineTemplateCatalog.Units.Count, MedicineTemplateCatalog.Routes.Count));
        var headerRange = ws.Range(1, 1, 1, 3);
        headerRange.Style.Fill.BackgroundColor = BrandTeal;
        headerRange.Style.Font.FontColor = White;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ApplyThinBorder(ws.Range(1, 1, maxRows, 3));
        ws.Column(1).Width = 28;
        ws.Column(2).Width = 16;
        ws.Column(3).Width = 18;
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
            map.Code, map.Name, map.Category, map.Unit, map.Route, map.Instructions, map.Description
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

    private static Regex CodeRegex() => new(@"^[A-Z0-9][A-Z0-9._-]*$", RegexOptions.Compiled);

    private sealed class HeaderMap
    {
        public int? Code { get; set; }
        public int? Name { get; set; }
        public int? Category { get; set; }
        public int? Unit { get; set; }
        public int? Route { get; set; }
        public int? Instructions { get; set; }
        public int? Description { get; set; }

        public bool TryAssign(string normalizedHeader, int column)
        {
            switch (normalizedHeader)
            {
                case "mã thuốc" when Code is null:
                    Code = column;
                    return true;
                case "tên thuốc" when Name is null:
                    Name = column;
                    return true;
                case "danh mục" or "nhóm thuốc" when Category is null:
                    Category = column;
                    return true;
                case "đơn vị" or "đơn vị tính" when Unit is null:
                    Unit = column;
                    return true;
                case "cách dùng" or "đường dùng" when Route is null:
                    Route = column;
                    return true;
                case "cách sử dụng" or "hướng dẫn sử dụng" or "hướng dẫn" when Instructions is null:
                    Instructions = column;
                    return true;
                case "mô tả" or "mô tả chi tiết" when Description is null:
                    Description = column;
                    return true;
                default:
                    return false;
            }
        }
    }
}
