using System.Globalization;
using System.Text;
using ClosedXML.Excel;
using DentalManagement.Api.Services;
using DentalManagement.Application.Inventory.Items.ListInventoryItems;
using Xunit;

namespace DentalManagement.Api.Tests;

public class InventoryExcelTests
{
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

    [Fact]
    public void Template_HasStyledTitleHeadersValidationAndSampleRows()
    {
        var bytes = InventoryExcelWorkbook.BuildTemplate();

        using var wb = new XLWorkbook(new MemoryStream(bytes));

        Assert.Contains(InventoryExcelWorkbook.SheetItems, wb.Worksheets.Select(s => s.Name));
        var ws = wb.Worksheet(InventoryExcelWorkbook.SheetItems);
        var catalog = wb.Worksheet(InventoryExcelWorkbook.SheetCatalog);
        Assert.Contains(InventoryExcelWorkbook.SheetGuide, wb.Worksheets.Select(s => s.Name));

        Assert.Equal("DANH MỤC VẬT TƯ NHA KHOA", ws.Cell("A1").GetString());
        Assert.Contains(ws.MergedRanges, r => r.RangeAddress.ToString() == "A1:H1");
        Assert.Contains("Giữ nguyên tên cột", ws.Cell("A2").GetString());

        var headers = Enumerable.Range(1, 8).Select(c => ws.Cell(4, c).GetString()).ToArray();
        Assert.Equal(TemplateHeaders, headers);

        // Data validation dropdowns (category/unit) and whole-number min stock on rows 5-500.
        var categoryDv = ws.Cell("D5").GetDataValidation();
        Assert.Equal(XLAllowedValues.List, categoryDv.AllowedValues);
        Assert.Contains(InventoryExcelWorkbook.SheetCatalog, categoryDv.Value);
        Assert.Equal(XLAllowedValues.List, ws.Cell("E500").GetDataValidation().AllowedValues);
        Assert.Equal(XLAllowedValues.List, ws.Cell("E5").GetDataValidation().AllowedValues);
        var minStockDv = ws.Cell("F5").GetDataValidation();
        Assert.Equal(XLAllowedValues.WholeNumber, minStockDv.AllowedValues);
        Assert.Equal(XLOperator.EqualOrGreaterThan, minStockDv.Operator);
        Assert.Equal("0", minStockDv.MinValue);
        Assert.Equal(XLAllowedValues.WholeNumber, ws.Cell("F500").GetDataValidation().AllowedValues);

        Assert.Equal(XLWorksheetVisibility.Hidden, catalog.Visibility);
        var catalogDv = ws.Cell("D5").GetDataValidation();
        Assert.Contains(RangeAddresses(catalogDv), a => a.StartsWith("D5:D", StringComparison.Ordinal));
        Assert.Contains(RangeAddresses(ws.Cell("E5").GetDataValidation()), a => a.StartsWith("E5:E", StringComparison.Ordinal));
        Assert.Contains(RangeAddresses(ws.Cell("F5").GetDataValidation()), a => a.StartsWith("F5:F", StringComparison.Ordinal));

        // Catalog values exposed for dropdowns.
        var catalogText = catalog.CellsUsed().Select(c => c.GetString()).ToHashSet();
        foreach (var category in InventoryTemplateCatalog.Categories)
        {
            Assert.Contains(category, catalogText);
        }

        foreach (var unit in InventoryTemplateCatalog.Units)
        {
            Assert.Contains(unit, catalogText);
        }

        // Sample rows from row 5.
        var lastRow = ws.LastRowUsed()!.RowNumber();
        var sampleCount = lastRow - 4;
        Assert.True(sampleCount >= 55, $"Expected at least 55 sample rows, got {sampleCount}.");
        Assert.Equal(sampleCount, InventoryTemplateCatalog.Items.Count);

        var codes = new List<string>();
        for (var row = 5; row <= lastRow; row++)
        {
            Assert.Equal(row - 4, ws.Cell(row, 1).GetValue<int>());
            var code = ws.Cell(row, 2).GetString();
            Assert.StartsWith("VT-", code);
            Assert.Equal(code.ToUpperInvariant(), code);
            codes.Add(code);
            Assert.False(string.IsNullOrWhiteSpace(ws.Cell(row, 3).GetString()));
            Assert.False(string.IsNullOrWhiteSpace(ws.Cell(row, 4).GetString()));
            Assert.False(string.IsNullOrWhiteSpace(ws.Cell(row, 5).GetString()));
            Assert.InRange(ws.Cell(row, 6).GetValue<int>(), 0, int.MaxValue);
        }

        Assert.Equal(codes.Count, codes.Distinct(StringComparer.OrdinalIgnoreCase).Count());

        // Template catalog categories/units are valid.
        foreach (var item in InventoryTemplateCatalog.Items)
        {
            Assert.Contains(item.Category, InventoryTemplateCatalog.Categories);
            Assert.Contains(item.Unit, InventoryTemplateCatalog.Units);
            Assert.InRange(item.MinimumStock, 5, 20);
        }

        Assert.Equal(4, ws.SheetView.SplitRow);
        Assert.True(ws.AutoFilter.IsEnabled);
        Assert.Equal($"A4:H{lastRow}", ws.AutoFilter.Range.RangeAddress.ToString());
        Assert.Equal(XLPageOrientation.Landscape, ws.PageSetup.PageOrientation);
        Assert.Equal(1, ws.PageSetup.PagesWide);
        Assert.Equal(4, ws.PageSetup.FirstRowToRepeatAtTop);
        Assert.Equal(4, ws.PageSetup.LastRowToRepeatAtTop);
    }

    [Fact]
    public void ParseImport_ReadsValidRows_SkipsBlankAndMapsHeaders()
    {
        using var stream = CreateWorkbook(ws =>
        {
            SetRow(ws, 1, "STT", "Mã vật tư", "Tên vật tư", "Phân loại", "Đơn vị tính", "Tồn tối thiểu", "Công ty", "Mô tả");
            SetRow(ws, 2, 1, " vt-001 ", "Composite A2", "Vật liệu trám răng", "Ống", 10, "3M", "Composite quang trùng màu A2");
            // row 3 intentionally blank
            SetRow(ws, 4, 2, "VT-002", "Găng tay nitrile", "Tiệt trùng & Bảo hộ", "Hộp");
        });

        var result = InventoryExcelWorkbook.ParseImport(stream);

        Assert.Empty(result.Issues);
        Assert.Equal(2, result.TotalRows);
        Assert.Equal(2, result.Rows.Count);

        var first = result.Rows[0];
        Assert.Equal(2, first.RowNumber);
        Assert.Equal("VT-001", first.Code);
        Assert.Equal("Composite A2", first.Name);
        Assert.Equal("Vật liệu trám răng", first.Category);
        Assert.Equal("Ống", first.Unit);
        Assert.Equal(10, first.MinimumStock);
        Assert.Equal("3M", first.Company);
        Assert.Equal("Composite quang trùng màu A2", first.Description);

        var second = result.Rows[1];
        Assert.Equal(4, second.RowNumber);
        Assert.Equal("VT-002", second.Code);
        Assert.Equal(0, second.MinimumStock);
        Assert.Null(second.Company);
        Assert.Null(second.Description);
    }

    [Fact]
    public void ParseImport_FindsHeaderWithinTenRows_AndNormalizesHeaderNames()
    {
        using var wb = new XLWorkbook();
        wb.AddWorksheet("Ghi chú").Cell("A1").Value = "Sheet không liên quan";
        var ws = wb.AddWorksheet(InventoryExcelWorkbook.SheetItems);
        ws.Cell("A1").Value = "DANH MỤC VẬT TƯ";
        SetRow(ws, 3, "STT", "  mã   vật tư * ", "Tên vật tư", "PHÂN LOẠI", "Đơn vị tính *", " tồn  tối thiểu ", "Công ty", "Mô tả");
        SetRow(ws, 4, 1, "vt-010", "Khay khám", "Dụng cụ tiêu hao", "Bộ", 3, "Việt Nam", "Khay inox");
        using var stream = Save(wb);

        var result = InventoryExcelWorkbook.ParseImport(stream);

        Assert.Empty(result.Issues);
        Assert.Single(result.Rows);
        Assert.Equal(4, result.Rows[0].RowNumber);
        Assert.Equal("VT-010", result.Rows[0].Code);
        Assert.Equal(3, result.Rows[0].MinimumStock);
    }

    [Fact]
    public void ParseImport_UsesFirstSheet_WhenNamedSheetIsMissing()
    {
        using var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("Sheet1");
        ws.Cell("A1").Value = "Danh sách";
        SetRow(ws, 5, "Mã vật tư", "Tên vật tư", "Phân loại", "Đơn vị tính", "Tồn tối thiểu");
        SetRow(ws, 6, "VT-020", "Bông gòn", "Dụng cụ tiêu hao", "Gói", 8);
        using var stream = Save(wb);

        var result = InventoryExcelWorkbook.ParseImport(stream);

        Assert.Empty(result.Issues);
        Assert.Single(result.Rows);
        Assert.Equal(6, result.Rows[0].RowNumber);
        Assert.Equal("VT-020", result.Rows[0].Code);
        Assert.Equal(8, result.Rows[0].MinimumStock);
    }

    [Fact]
    public void ParseImport_ReportsInvalidRows_AndRejectsBadFile()
    {
        using (var missingColumn = CreateWorkbook(ws =>
               {
                   SetRow(ws, 1, "STT", "Mã vật tư", "Tên vật tư", "Phân loại");
                   SetRow(ws, 2, 1, "VT-001", "Composite A2", "Vật liệu trám răng");
               }))
        {
            var ex = Assert.Throws<InvalidDataException>(() => InventoryExcelWorkbook.ParseImport(missingColumn));
            Assert.Contains("Thiếu cột bắt buộc", ex.Message);
            Assert.Contains("Đơn vị tính", ex.Message);
        }

        using (var stream = CreateWorkbook(ws =>
               {
                   SetRow(ws, 1, "STT", "Mã vật tư", "Tên vật tư", "Phân loại", "Đơn vị tính", "Tồn tối thiểu", "Công ty", "Mô tả");
                   SetRow(ws, 2, 1, "VT-001", "Composite A2", "Vật liệu trám răng", "Ống", 5);
                   SetRow(ws, 3, 2, "VT-002", "", "Vật liệu trám răng", "Hộp", 5);
                   SetRow(ws, 4, 3, "VT-003", "Tên vật tư 3", "Nội nha", "", 5);
                   SetRow(ws, 5, 4, "VT-004", "Tên vật tư 4", "Nội nha", "Ống", -2);
                   // row 6 intentionally blank
                   SetRow(ws, 7, 5, " vt-001 ", "Trùng mã", "Nội nha", "Hộp", 5);
                   SetRow(ws, 8, 6, "VT-005", "Tên vật tư 5", "Nội nha", "Hộp", 12);
                   SetRow(ws, 9, 7, "VT-006", "Tên vật tư 6", "Nội nha", "Hộp", "abc");
               }))
        {
            var result = InventoryExcelWorkbook.ParseImport(stream);

            Assert.Equal(7, result.TotalRows);
            Assert.Equal(["VT-001", "VT-005"], result.Rows.Select(r => r.Code).ToArray());
            Assert.Equal(5, result.Issues.Count);

            Assert.Equal([3, 4, 5, 7, 9], result.Issues.Select(i => i.Row).ToArray());

            var missingName = result.Issues.Single(i => i.Row == 3);
            Assert.Equal("VT-002", missingName.Code);
            Assert.Contains("Tên vật tư", missingName.Message);

            var missingUnit = result.Issues.Single(i => i.Row == 4);
            Assert.Equal("VT-003", missingUnit.Code);
            Assert.Contains("Đơn vị tính", missingUnit.Message);

            var negative = result.Issues.Single(i => i.Row == 5);
            Assert.Equal("VT-004", negative.Code);
            Assert.Contains("Tồn tối thiểu", negative.Message);

            var duplicate = result.Issues.Single(i => i.Row == 7);
            Assert.Equal("VT-001", duplicate.Code);
            Assert.Contains("trùng", duplicate.Message, StringComparison.OrdinalIgnoreCase);

            var notNumber = result.Issues.Single(i => i.Row == 9);
            Assert.Equal("VT-006", notNumber.Code);
            Assert.Contains("Tồn tối thiểu", notNumber.Message);
        }
    }

    [Fact]
    public void ParseImport_RejectsGarbageFileAndTooManyRows()
    {
        using (var garbage = new MemoryStream(Encoding.UTF8.GetBytes("not an excel workbook")))
        {
            var ex = Assert.Throws<InvalidDataException>(() => InventoryExcelWorkbook.ParseImport(garbage));
            Assert.Contains("Tệp Excel không hợp lệ", ex.Message);
        }

        using (var stream = CreateWorkbook(ws =>
               {
                   SetRow(ws, 1, "Mã vật tư", "Tên vật tư", "Phân loại", "Đơn vị tính", "Tồn tối thiểu");
                   for (var i = 0; i < 1001; i++)
                   {
                       SetRow(ws, i + 2, $"VT-{i + 1:0000}", $"Vật tư {i + 1}", "Khác", "Cái", 1);
                   }
               }))
        {
            var ex = Assert.Throws<InvalidDataException>(() => InventoryExcelWorkbook.ParseImport(stream));
            Assert.Contains("Tệp vượt quá 1.000 dòng dữ liệu.", ex.Message);
        }
    }

    [Fact]
    public void BuildExport_HasTitleTotalsAndLowStockFormatting()
    {
        // Clock timestamps are UTC; export must display clinic local time (+07).
        var createdAt = new DateTimeOffset(2026, 12, 1, 1, 30, 0, TimeSpan.Zero);
        var clinicId = Guid.NewGuid();
        var items = new List<InventoryItemDto>
        {
            new(Guid.NewGuid(), clinicId, "VT-001", "Găng tay nitrile", "Tiệt trùng & Bảo hộ", "Hộp", 10, 5, true, "Găng tay size M", true, createdAt, createdAt, "MedPlus"),
            new(Guid.NewGuid(), clinicId, "VT-002", "Composite A2", "Vật liệu trám răng", "Ống", 5, 0, false, null, false, createdAt, createdAt, null)
        };
        var generatedAt = new DateTimeOffset(2026, 12, 19, 9, 30, 0, TimeSpan.FromHours(7));

        var bytes = InventoryExcelWorkbook.BuildExport("Chi nhánh Quận 1", items, generatedAt);

        using var wb = new XLWorkbook(new MemoryStream(bytes));
        Assert.Contains(InventoryExcelWorkbook.SheetItems, wb.Worksheets.Select(s => s.Name));
        var ws = wb.Worksheet(InventoryExcelWorkbook.SheetItems);

        var titleText = string.Join(" ", Enumerable.Range(1, 3).Select(r => ws.Cell(r, 1).GetString()));
        Assert.Contains("DANH SÁCH VẬT TƯ", titleText);
        Assert.Contains("Chi nhánh Quận 1", titleText);
        Assert.Contains("19/12/2026 09:30", titleText);
        Assert.Contains("2 vật tư", titleText);
        Assert.True(ws.Range("A1:K1").IsMerged());

        var headers = Enumerable.Range(1, 11).Select(c => ws.Cell(4, c).GetString()).ToArray();
        Assert.Equal(ExportHeaders, headers);

        // Sorted by name like the API: Composite A2 then Găng tay nitrile.
        Assert.Equal("VT-002", ws.Cell("B5").GetString());
        Assert.Equal("Ngừng dùng", ws.Cell("J5").GetString());
        Assert.Equal("01/12/2026 08:30", ws.Cell("K5").GetFormattedString(CultureInfo.InvariantCulture));
        Assert.Equal("VT-001", ws.Cell("B6").GetString());
        Assert.Equal("Sắp hết", ws.Cell("J6").GetString());
        Assert.Equal("01/12/2026 08:30", ws.Cell("K6").GetFormattedString(CultureInfo.InvariantCulture));

        // Totals row at row 7 with SUM formulas over F and G.
        var totalRow = Array.FindIndex(Enumerable.Range(1, 20).ToArray(), r => ws.Cell(r, 1).GetString().Contains("Tổng cộng")) + 1;
        Assert.Equal(7, totalRow);
        Assert.Contains("SUM(", ws.Cell(7, 6).FormulaA1);
        Assert.Contains("F5:F6", ws.Cell(7, 6).FormulaA1);
        Assert.Contains("SUM(", ws.Cell(7, 7).FormulaA1);
        Assert.Contains("G5:G6", ws.Cell(7, 7).FormulaA1);

        Assert.Equal(4, ws.SheetView.SplitRow);
        Assert.True(ws.AutoFilter.IsEnabled);
        Assert.True(ws.ConditionalFormats.Count() >= 4);
        Assert.Equal(XLPageOrientation.Landscape, ws.PageSetup.PageOrientation);
        Assert.Equal(1, ws.PageSetup.PagesWide);
        Assert.Equal(4, ws.PageSetup.FirstRowToRepeatAtTop);

        var headerText = ws.PageSetup.Header.GetText(XLHFOccurrence.OddPages);
        Assert.Contains("Chi nhánh Quận 1", headerText);
        var footerText = ws.PageSetup.Footer.GetText(XLHFOccurrence.OddPages);
        Assert.Contains("&P", footerText);
    }

    [Fact]
    public void ParseImport_RoundTripsGeneratedTemplate()
    {
        using var stream = new MemoryStream(InventoryExcelWorkbook.BuildTemplate());

        var result = InventoryExcelWorkbook.ParseImport(stream);

        Assert.Empty(result.Issues);
        Assert.Equal(InventoryTemplateCatalog.Items.Count, result.TotalRows);
        Assert.Equal(InventoryTemplateCatalog.Items.Count, result.Rows.Count);
        Assert.Equal("VT-TR-001", result.Rows[0].Code);
    }

    [Fact]
    public void BuildExport_HandlesEmptyList()
    {
        var bytes = InventoryExcelWorkbook.BuildExport("Phòng khám A", [], DateTimeOffset.UtcNow);

        using var wb = new XLWorkbook(new MemoryStream(bytes));
        var ws = wb.Worksheet(InventoryExcelWorkbook.SheetItems);

        Assert.Contains("0 vật tư", ws.Cell("A3").GetString());
        Assert.Equal("Tổng cộng", ws.Cell("A5").GetString());
        Assert.Equal(0, ws.Cell("E5").GetValue<int>());
        Assert.True(ws.AutoFilter.IsEnabled);
    }

    private static IEnumerable<string> RangeAddresses(IXLDataValidation validation)
        => validation.Ranges.Select(r => r?.RangeAddress?.ToString() ?? string.Empty);

    private static MemoryStream CreateWorkbook(Action<IXLWorksheet> configure)
    {
        using var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("Sheet1");
        configure(ws);
        return Save(wb);
    }

    private static MemoryStream Save(XLWorkbook workbook)
    {
        var ms = new MemoryStream();
        workbook.SaveAs(ms);
        ms.Position = 0;
        return ms;
    }

    private static void SetRow(IXLWorksheet ws, int row, params object?[] values)
    {
        for (var i = 0; i < values.Length; i++)
        {
            switch (values[i])
            {
                case null:
                    break;
                case string text:
                    ws.Cell(row, i + 1).Value = text;
                    break;
                case int number:
                    ws.Cell(row, i + 1).Value = number;
                    break;
                default:
                    ws.Cell(row, i + 1).Value = values[i]!.ToString();
                    break;
            }
        }
    }
}
