using System.Text;
using ClosedXML.Excel;
using DentalManagement.Api.Services;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Inventory;
using Xunit;

namespace DentalManagement.Api.Tests;

public class MedicineExcelTests
{
    private static readonly string[] TemplateHeaders =
    [
        "STT", "Mã thuốc", "Tên thuốc", "Danh mục", "Đơn vị", "Cách dùng", "Cách sử dụng", "Mô tả"
    ];

    private static readonly string[] ExportHeaders =
    [
        "STT", "Mã thuốc", "Tên thuốc", "Danh mục", "Đơn vị", "Cách dùng", "Cách sử dụng", "Mô tả", "Ngày tạo"
    ];

    [Fact]
    public void Template_HasTitleHeadersValidationAndSampleRows()
    {
        var bytes = MedicineExcelWorkbook.BuildTemplate();

        using var wb = new XLWorkbook(new MemoryStream(bytes));

        Assert.True(wb.TryGetWorksheet(MedicineExcelWorkbook.SheetItems, out var ws));
        Assert.True(wb.TryGetWorksheet(MedicineExcelWorkbook.SheetCatalog, out var catalog));
        Assert.True(wb.TryGetWorksheet(MedicineExcelWorkbook.SheetGuide, out _));

        Assert.Equal("DANH MỤC THUỐC NHA KHOA", ws.Cell("A1").GetString());
        Assert.Contains(ws.MergedRanges, r => r.RangeAddress.ToString() == "A1:H1");
        Assert.Equal(TemplateHeaders, Enumerable.Range(1, 8).Select(c => ws.Cell(4, c).GetString()).ToArray());

        Assert.Equal(XLAllowedValues.List, ws.Cell("D5").GetDataValidation().AllowedValues);
        Assert.Equal(XLAllowedValues.List, ws.Cell("E5").GetDataValidation().AllowedValues);
        Assert.Equal(XLAllowedValues.List, ws.Cell("F5").GetDataValidation().AllowedValues);
        Assert.Equal(XLAllowedValues.List, ws.Cell("D500").GetDataValidation().AllowedValues);
        Assert.Equal(XLWorksheetVisibility.Hidden, catalog.Visibility);

        var lastRow = ws.LastRowUsed()!.RowNumber();
        var sampleCount = lastRow - 4;
        Assert.True(sampleCount >= 30, $"Expected at least 30 sample rows, got {sampleCount}.");
        Assert.Equal(sampleCount, MedicineTemplateCatalog.Items.Count);

        var codes = new List<string>();
        for (var row = 5; row <= lastRow; row++)
        {
            var code = ws.Cell(row, 2).GetString();
            Assert.StartsWith("TH-", code);
            codes.Add(code);
            Assert.False(string.IsNullOrWhiteSpace(ws.Cell(row, 3).GetString()));
            Assert.Contains(ws.Cell(row, 4).GetString(), MedicineTemplateCatalog.Categories);
            Assert.Contains(ws.Cell(row, 5).GetString(), MedicineTemplateCatalog.Units);
            Assert.Contains(ws.Cell(row, 6).GetString(), MedicineTemplateCatalog.Routes);
        }

        Assert.Equal(codes.Count, codes.Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Assert.Equal(4, ws.SheetView.SplitRow);
        Assert.True(ws.AutoFilter.IsEnabled);
        Assert.Equal(XLPageOrientation.Landscape, ws.PageSetup.PageOrientation);
    }

    [Fact]
    public void ParseImport_ReadsValidRows_SkipsBlankAndMapsHeaders()
    {
        using var wb = CreateWorkbook(ws =>
        {
            SetRow(ws, 1, "STT", "Mã thuốc", "Tên thuốc", "Danh mục", "Đơn vị", "Cách dùng", "Cách sử dụng", "Mô tả");
            SetRow(ws, 2, 1, " th-001 ", "Amoxicillin 500mg", "Kháng sinh", "Viên", "Uống", "Uống sau ăn", "Kháng sinh");
            // row 3 blank
            SetRow(ws, 4, 2, "", "Paracetamol 500mg", "Giảm đau", "Viên", "Uống");
        });
        using var stream = Save(wb);

        var result = MedicineExcelWorkbook.ParseImport(stream);

        Assert.Empty(result.Issues);
        Assert.Equal(2, result.TotalRows);
        Assert.Equal(2, result.Rows.Count);
        Assert.Equal("TH-001", result.Rows[0].Code);
        Assert.Equal("Uống sau ăn", result.Rows[0].Instructions);
        Assert.Equal("Kháng sinh", result.Rows[0].Description);
        Assert.Equal("", result.Rows[1].Code);
        Assert.Null(result.Rows[1].Instructions);
    }

    [Fact]
    public void ParseImport_FindsHeaderWithinTenRows_AndRejectsInvalidRows()
    {
        using (var wb = new XLWorkbook())
        {
            wb.AddWorksheet("Ghi chú").Cell("A1").Value = "Không liên quan";
            var ws = wb.AddWorksheet(MedicineExcelWorkbook.SheetItems);
            SetRow(ws, 3, "STT", "Mã thuốc *", "Tên thuốc *", "Danh mục *", "Đơn vị tính *", "Cách dùng *", "Cách sử dụng", "Mô tả");
            SetRow(ws, 4, 1, "th-010", "Ibuprofen 400mg", "Kháng viêm", "Viên", "Uống");
            SetRow(ws, 5, 2, "TH-011", "", "Kháng viêm", "Viên", "Uống");
            SetRow(ws, 6, 3, "TH-012", "Thuốc thiếu đơn vị", "Kháng viêm", "", "Uống");
            SetRow(ws, 7, 4, "TH-010", "Trùng mã", "Kháng viêm", "Viên", "Uống");
            using var stream = Save(wb);
            var result = MedicineExcelWorkbook.ParseImport(stream);
            Assert.Single(result.Rows);
            Assert.Equal(4, result.Rows[0].RowNumber);
            Assert.Equal("TH-010", result.Rows[0].Code);
            Assert.Equal([5, 6, 7], result.Issues.Select(i => i.Row).ToArray());
            Assert.Contains("Tên thuốc", result.Issues.Single(i => i.Row == 5).Message);
            Assert.Contains("Đơn vị", result.Issues.Single(i => i.Row == 6).Message);
            Assert.Contains("trùng", result.Issues.Single(i => i.Row == 7).Message, StringComparison.OrdinalIgnoreCase);
        }

        using (var wb = new XLWorkbook())
        {
            var ws = wb.AddWorksheet(MedicineExcelWorkbook.SheetItems);
            SetRow(ws, 1, "STT", "Tên thuốc", "Danh mục", "Cách dùng");
            using var stream = Save(wb);
            var ex = Assert.Throws<InvalidDataException>(() => MedicineExcelWorkbook.ParseImport(stream));
            Assert.Contains("Thiếu cột bắt buộc", ex.Message);
            Assert.Contains("Đơn vị", ex.Message);
        }
    }

    [Fact]
    public void ParseImport_RejectsGarbageFileAndTooManyRows()
    {
        using (var garbage = new MemoryStream(Encoding.UTF8.GetBytes("not an excel workbook")))
        {
            var ex = Assert.Throws<InvalidDataException>(() => MedicineExcelWorkbook.ParseImport(garbage));
            Assert.Contains("Tệp Excel không hợp lệ", ex.Message);
        }

        using (var wb = CreateWorkbook(ws =>
               {
                   SetRow(ws, 1, "Mã thuốc", "Tên thuốc", "Danh mục", "Đơn vị", "Cách dùng");
                   for (var i = 0; i < 1001; i++)
                   {
                       SetRow(ws, i + 2, $"TH-{i + 1:0000}", $"Thuốc {i + 1}", "Khác", "Viên", "Uống");
                   }
               }))
        {
            using var stream = Save(wb);
            var ex = Assert.Throws<InvalidDataException>(() => MedicineExcelWorkbook.ParseImport(stream));
            Assert.Contains("Tệp vượt quá 1.000 dòng dữ liệu.", ex.Message);
        }
    }

    [Fact]
    public void BuildExport_HasTitleHeadersAndTotals()
    {
        var createdAt = new DateTimeOffset(2026, 12, 1, 8, 0, 0, TimeSpan.FromHours(7));
        var medicines = new List<MedicineExportRow>
        {
            new("TH-002", "Paracetamol 500mg", "Giảm đau", "Viên", "Uống", "Uống khi đau", "<p>Giảm đau &amp; hạ sốt</p>", createdAt),
            new("TH-001", "Amoxicillin 500mg", "Kháng sinh", "Viên", "Uống", "Uống sau ăn", "<p>Kháng sinh</p>", createdAt)
        };
        var generatedAt = new DateTimeOffset(2026, 12, 19, 9, 30, 0, TimeSpan.FromHours(7));

        var bytes = MedicineExcelWorkbook.BuildExport("Chi nhánh Quận 1", medicines, generatedAt);

        using var wb = new XLWorkbook(new MemoryStream(bytes));
        Assert.True(wb.TryGetWorksheet(MedicineExcelWorkbook.SheetItems, out var ws));
        var titleText = string.Join(" ", Enumerable.Range(1, 3).Select(r => ws.Cell(r, 1).GetString()));
        Assert.Contains("DANH MỤC THUỐC", titleText);
        Assert.Contains("Chi nhánh Quận 1", titleText);
        Assert.Contains("19/12/2026 09:30", titleText);
        Assert.Contains("2 thuốc", titleText);
        Assert.Equal(ExportHeaders, Enumerable.Range(1, 9).Select(c => ws.Cell(4, c).GetString()).ToArray());

        Assert.Equal("TH-001", ws.Cell("B5").GetString());
        Assert.Equal("TH-002", ws.Cell("B6").GetString());
        Assert.Equal("Giảm đau & hạ sốt", ws.Cell("H6").GetString());
        Assert.Contains("COUNTA(", ws.Cell("E7").FormulaA1);
        Assert.Equal(4, ws.SheetView.SplitRow);
        Assert.True(ws.AutoFilter.IsEnabled);
    }

    [Fact]
    public async Task ImportAsync_CreatesUpdatesAndSkipsInvalidRows()
    {
        var clinicId = Guid.NewGuid();
        var inventory = new FakeInventoryRepository();
        var existing = InventoryItem.Create(clinicId, "TH-001", "Amoxicillin 500mg", "Kháng sinh", "Viên", 0, null, DateTimeOffset.UtcNow).Value!;
        existing.SetMedicineDetails(new MedicineDetails("Uống", "Cũ", "<p>Cũ</p>"));
        await inventory.AddAsync(existing, CancellationToken.None);
        var supply = InventoryItem.Create(clinicId, "VT-001", "Găng tay", "Bảo hộ", "Hộp", 0, null, DateTimeOffset.UtcNow).Value!;
        await inventory.AddAsync(supply, CancellationToken.None);
        var paracetamol = InventoryItem.Create(clinicId, "TH-050", "Paracetamol 500mg", "Giảm đau", "Viên", 0, null, DateTimeOffset.UtcNow).Value!;
        paracetamol.SetMedicineDetails(new MedicineDetails("Uống", null, null));
        await inventory.AddAsync(paracetamol, CancellationToken.None);

        var service = new MedicineExcelService(inventory, null!, new FakeClock());
        using var wb = CreateWorkbook(ws =>
        {
            SetRow(ws, 1, "STT", "Mã thuốc", "Tên thuốc", "Danh mục", "Đơn vị", "Cách dùng", "Cách sử dụng", "Mô tả");
            SetRow(ws, 2, 1, "th-001", "Amoxicillin 500mg (mới)", "Kháng sinh", "Viên", "Uống", "Uống sau ăn", "<b>Mô tả mới</b>");
            SetRow(ws, 3, 2, "", "Thuốc mới", "Giảm đau", "Viên", "Uống", "", "Ghi chú");
            SetRow(ws, 4, 3, "TH-002", "Paracetamol 500mg", "Giảm đau", "Viên", "Uống");
            SetRow(ws, 5, 4, "VT-001", "Trùng mã vật tư", "Khác", "Viên", "Uống");
            SetRow(ws, 6, 5, "", "Thuốc mới", "Giảm đau", "Viên", "Uống");
        });
        using var stream = Save(wb);

        var result = await service.ImportAsync(clinicId, stream, CancellationToken.None);

        Assert.True(result.IsSuccess);
        var value = result.Value!;
        Assert.Equal(5, value.TotalRows);
        Assert.Equal(1, value.Imported);
        Assert.Equal(1, value.Updated);
        Assert.Equal(3, value.Skipped);
        Assert.Equal([4, 5, 6], value.Errors.Select(e => e.Row).ToArray());
        Assert.Contains("đã tồn tại với mã", value.Errors.Single(e => e.Row == 4).Message);
        Assert.Contains("không phải thuốc", value.Errors.Single(e => e.Row == 5).Message);
        Assert.Contains("đã tồn tại", value.Errors.Single(e => e.Row == 6).Message);

        var updated = Assert.Single(inventory.Items, item => item.Code == "TH-001");
        Assert.Equal("Amoxicillin 500mg (mới)", updated.Name);
        Assert.Equal("Uống", updated.Medicine!.Route);
        Assert.Equal("Uống sau ăn", updated.Medicine.Instructions);
        Assert.Contains("&lt;b&gt;Mô tả mới&lt;/b&gt;", updated.Medicine.DescriptionHtml);

        var created = Assert.Single(inventory.Items, item => item.Name == "Thuốc mới");
        Assert.StartsWith("TH-", created.Code);
        Assert.Equal("Ghi chú", MedicineExcelWorkbook.HtmlToPlainText(created.Medicine!.DescriptionHtml));
        Assert.Equal("Uống", created.Medicine.Route);
    }

    [Fact]
    public async Task ImportAsync_SampleTemplate_CreatesThenUpdatesAllRows()
    {
        var clinicId = Guid.NewGuid();
        var inventory = new FakeInventoryRepository();
        var service = new MedicineExcelService(inventory, null!, new FakeClock());

        var first = await service.ImportAsync(clinicId, new MemoryStream(MedicineExcelWorkbook.BuildTemplate()), CancellationToken.None);

        Assert.True(first.IsSuccess);
        Assert.Empty(first.Value!.Errors);
        Assert.Equal(MedicineTemplateCatalog.Items.Count, first.Value.TotalRows);
        Assert.Equal(MedicineTemplateCatalog.Items.Count, first.Value.Imported);
        Assert.Equal(0, first.Value.Updated);
        Assert.Equal(MedicineTemplateCatalog.Items.Count, inventory.Items.Count);
        Assert.All(inventory.Items, item => Assert.NotNull(item.Medicine));

        var second = await service.ImportAsync(clinicId, new MemoryStream(MedicineExcelWorkbook.BuildTemplate()), CancellationToken.None);

        Assert.True(second.IsSuccess);
        Assert.Empty(second.Value!.Errors);
        Assert.Equal(0, second.Value.Imported);
        Assert.Equal(MedicineTemplateCatalog.Items.Count, second.Value.Updated);
        Assert.Equal(MedicineTemplateCatalog.Items.Count, inventory.Items.Count);
    }

    private static XLWorkbook CreateWorkbook(Action<IXLWorksheet> configure)
    {
        var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("Sheet1");
        configure(ws);
        return wb;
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

    private sealed class FakeClock : IClock
    {
        public DateTimeOffset UtcNow { get; } = new(2026, 12, 19, 8, 0, 0, TimeSpan.Zero);
    }

    private sealed class FakeInventoryRepository : IInventoryItemRepository
    {
        public List<InventoryItem> Items { get; } = [];

        public Task<InventoryItem?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(Items.FirstOrDefault(item => item.Id == id));

        public Task<bool> ExistsByCodeAsync(Guid clinicId, string code, Guid? excludingId, CancellationToken cancellationToken) =>
            Task.FromResult(Items.Any(item => item.ClinicId == clinicId && item.Code == code && item.Id != excludingId));

        public Task<IReadOnlyList<InventoryItem>> ListByClinicAsync(Guid clinicId, string? search, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<InventoryItem>>(Items
                .Where(item => item.ClinicId == clinicId)
                .Where(item => string.IsNullOrWhiteSpace(search) ||
                    item.Name.Contains(search, StringComparison.OrdinalIgnoreCase) ||
                    item.Code.Contains(search, StringComparison.OrdinalIgnoreCase) ||
                    item.Category.Contains(search, StringComparison.OrdinalIgnoreCase))
                .ToList());

        public Task AddAsync(InventoryItem item, CancellationToken cancellationToken)
        {
            Items.Add(item);
            return Task.CompletedTask;
        }

        public Task ReplaceAsync(InventoryItem item, CancellationToken cancellationToken)
        {
            Items.RemoveAll(existing => existing.Id == item.Id);
            Items.Add(item);
            return Task.CompletedTask;
        }
    }
}
