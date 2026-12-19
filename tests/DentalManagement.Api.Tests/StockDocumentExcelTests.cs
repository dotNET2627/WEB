using System.Text;
using ClosedXML.Excel;
using DentalManagement.Api.Services;
using DentalManagement.Domain.Inventory;
using Xunit;

namespace DentalManagement.Api.Tests;

public class StockDocumentExcelTests
{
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

    [Fact]
    public void Template_Receipt_HasHeadersSampleRowsAndHiddenCatalog()
    {
        var items = new[]
        {
            CreateItem("VT-001", "Găng tay nitrile", "Hộp"),
            CreateItem("VT-002", "Composite A2", "Ống"),
            CreateItem("VT-003", "Không dùng", "Cái", active: false)
        };
        var bytes = StockDocumentExcelWorkbook.BuildTemplate(StockDocumentExcelKind.Receipt, items, new DateOnly(2026, 12, 19));

        using var wb = new XLWorkbook(new MemoryStream(bytes));
        Assert.True(wb.TryGetWorksheet(StockDocumentExcelWorkbook.SheetReceipt, out var ws));
        Assert.True(wb.TryGetWorksheet(StockDocumentExcelWorkbook.SheetGuide, out _));
        Assert.True(wb.TryGetWorksheet(StockDocumentExcelWorkbook.SheetItems, out var catalog));
        Assert.Equal(XLWorksheetVisibility.Hidden, catalog.Visibility);
        Assert.Equal(ReceiptHeaders, Enumerable.Range(1, 12).Select(c => ws.Cell(4, c).GetString()).ToArray());
        Assert.Equal("PN-MAU-01", ws.Cell(5, 1).GetString());
        Assert.Equal("VT-001", ws.Cell(5, 7).GetString());
        Assert.Equal("LO-MAU-01", ws.Cell(5, 9).GetString());
        Assert.Equal(10, ws.Cell(5, 11).GetValue<int>());
        Assert.Equal("VT-002", ws.Cell(6, 7).GetString());
        Assert.DoesNotContain(catalog.CellsUsed(), cell => cell.GetString() == "VT-003");
        Assert.Equal(4, ws.SheetView.SplitRow);
    }

    [Fact]
    public void Template_Issue_HasHeadersAndFefoSample()
    {
        var items = new[] { CreateItem("VT-001", "Paracetamol 500mg", "Viên") };
        var bytes = StockDocumentExcelWorkbook.BuildTemplate(StockDocumentExcelKind.Issue, items, new DateOnly(2026, 12, 19));

        using var wb = new XLWorkbook(new MemoryStream(bytes));
        Assert.True(wb.TryGetWorksheet(StockDocumentExcelWorkbook.SheetIssue, out var ws));
        Assert.Equal(IssueHeaders, Enumerable.Range(1, 9).Select(c => ws.Cell(4, c).GetString()).ToArray());
        Assert.Equal("PX-MAU-01", ws.Cell(5, 1).GetString());
        Assert.Equal("Procedure", ws.Cell(5, 3).GetString());
        Assert.Equal("VT-001", ws.Cell(5, 6).GetString());
        Assert.Equal(string.Empty, ws.Cell(5, 8).GetString());
        Assert.Equal(1, ws.Cell(5, 9).GetValue<int>());
    }

    [Fact]
    public void ParseImport_Receipt_ReadsRowsAndReportsInvalidRowGroup()
    {
        using var wb = CreateWorkbook(ws =>
        {
            SetRow(ws, 1, ReceiptHeaders);
            SetRow(ws, 2, "PN-001", "19/12/2026", "NCC A", "HD-01", "Có", "Ghi chú", "vt-001", "Găng tay", "lo-01", "19/12/2027", 10, 15000);
            // row 3 blank
            SetRow(ws, 4, "PN-002", "", "", "", "Không", "", "VT-002", "Composite", "LO-02", "2027-12-19", 5, 0);
            SetRow(ws, 5, "PN-001", "", "", "", "", "", "", "Thiếu mã", "LO-03", "19/12/2027", 1, 1000);
        });
        using var stream = Save(wb);

        var result = StockDocumentExcelWorkbook.ParseImport(StockDocumentExcelKind.Receipt, stream);

        Assert.Equal(3, result.TotalRows);
        Assert.Equal(2, result.TotalGroups);
        Assert.Equal(2, result.Rows.Count);
        Assert.Single(result.Issues);
        Assert.Equal(5, result.Issues[0].Row);
        Assert.Equal("PN-001", result.Issues[0].Group);

        var first = result.Rows[0];
        Assert.Equal("PN-001", first.Group);
        Assert.Equal(new DateOnly(2026, 12, 19), first.PostingDate);
        Assert.Equal("NCC A", first.SupplierName);
        Assert.Equal("HD-01", first.Reference);
        Assert.True(first.Paid);
        Assert.Equal("VT-001", first.ItemCode);
        Assert.Equal("LO-01", first.BatchNumber);
        Assert.Equal(new DateOnly(2027, 12, 19), first.ExpirationDate);
        Assert.Equal(10, first.Quantity);
        Assert.Equal(15000m, first.UnitCost);

        var second = result.Rows[1];
        Assert.Equal("PN-002", second.Group);
        Assert.Null(second.PostingDate);
        Assert.False(second.Paid);
        Assert.Equal(5, second.Quantity);
    }

    [Fact]
    public void ParseImport_Issue_MapsPurposesAndRequiresBatchForDisposal()
    {
        using var wb = CreateWorkbook(ws =>
        {
            SetRow(ws, 1, IssueHeaders);
            SetRow(ws, 2, "PX-001", "19/12/2026", "Sử dụng", "PX-01", "Dùng thủ thuật", "VT-001", "Găng tay", "", 2);
            SetRow(ws, 3, "PX-002", "", "Hủy hỏng", "", "Hết hạn", "VT-002", "Composite", "LO-02", 3);
            SetRow(ws, 4, "PX-003", "", "Disposal", "", "Thiếu lô", "VT-002", "Composite", "", 1);
        });
        using var stream = Save(wb);

        var result = StockDocumentExcelWorkbook.ParseImport(StockDocumentExcelKind.Issue, stream);

        Assert.Equal(3, result.TotalRows);
        Assert.Equal(3, result.TotalGroups);
        Assert.Equal(2, result.Rows.Count);
        Assert.Equal(StockIssuePurpose.Procedure, result.Rows[0].Purpose);
        Assert.Null(result.Rows[0].BatchNumber);
        Assert.Equal(StockIssuePurpose.Disposal, result.Rows[1].Purpose);
        Assert.Equal("LO-02", result.Rows[1].BatchNumber);
        var issue = Assert.Single(result.Issues);
        Assert.Equal(4, issue.Row);
        Assert.Equal("PX-003", issue.Group);
        Assert.Contains("Số lô", issue.Message);
    }

    [Fact]
    public void ParseImport_RejectsMissingColumnsGarbageAndTooManyRows()
    {
        using (var wb = CreateWorkbook(ws =>
               {
                   SetRow(ws, 1, "Nhóm phiếu", "Mã vật tư", "Số lượng");
                   SetRow(ws, 2, "PN-001", "VT-001", 1);
               }))
        {
            using var stream = Save(wb);
            var ex = Assert.Throws<InvalidDataException>(() => StockDocumentExcelWorkbook.ParseImport(StockDocumentExcelKind.Receipt, stream));
            Assert.Contains("Thiếu cột bắt buộc", ex.Message);
            Assert.Contains("Số lô", ex.Message);
        }

        using (var garbage = new MemoryStream(Encoding.UTF8.GetBytes("not an excel workbook")))
        {
            var ex = Assert.Throws<InvalidDataException>(() => StockDocumentExcelWorkbook.ParseImport(StockDocumentExcelKind.Issue, garbage));
            Assert.Contains("Tệp Excel không hợp lệ", ex.Message);
        }

        using (var wb = CreateWorkbook(ws =>
               {
                   SetRow(ws, 1, "Nhóm phiếu", "Mục đích", "Ghi chú", "Mã vật tư", "Số lượng");
                   for (var i = 0; i < 1001; i++)
                   {
                       SetRow(ws, i + 2, $"PX-{i + 1:0000}", "Procedure", "Lý do", "VT-001", 1);
                   }
               }))
        {
            using var stream = Save(wb);
            var ex = Assert.Throws<InvalidDataException>(() => StockDocumentExcelWorkbook.ParseImport(StockDocumentExcelKind.Issue, stream));
            Assert.Contains("Tệp vượt quá 1.000 dòng dữ liệu.", ex.Message);
        }
    }

    [Fact]
    public void EmbeddedDataTemplates_HaveFullColumnsAndParseWithoutIssues()
    {
        var receiptBytes = StockDocumentExcelWorkbook.LoadDataTemplate(StockDocumentExcelKind.Receipt);
        using (var wb = new XLWorkbook(new MemoryStream(receiptBytes)))
        {
            Assert.True(wb.TryGetWorksheet(StockDocumentExcelWorkbook.SheetReceipt, out var ws));
            Assert.Equal(ReceiptHeaders, Enumerable.Range(1, 12).Select(c => ws.Cell(4, c).GetString()).ToArray());
        }
        var receipt = StockDocumentExcelWorkbook.ParseImport(StockDocumentExcelKind.Receipt, new MemoryStream(receiptBytes));
        Assert.Empty(receipt.Issues);
        Assert.True(receipt.Rows.Count >= 70, $"Expected at least 70 receipt rows, got {receipt.Rows.Count}.");
        Assert.True(receipt.TotalGroups >= 4);
        Assert.Contains(receipt.Rows, row => row.ItemCode == "TH-001" && row.Group == "PN-20261215-01");
        Assert.Contains(receipt.Rows, row => row.ItemCode == "VT-TR-001" && row.Group == "PN-20261214-01");
        Assert.Contains(receipt.Rows, row => row.ItemCode == "VT-NN-008" && row.ExpirationDate == new DateOnly(2028, 12, 31));
        Assert.Contains(receipt.Rows, row => row.Paid == false && row.Group == "PN-20261216-01");

        var issueBytes = StockDocumentExcelWorkbook.LoadDataTemplate(StockDocumentExcelKind.Issue);
        using (var wb = new XLWorkbook(new MemoryStream(issueBytes)))
        {
            Assert.True(wb.TryGetWorksheet(StockDocumentExcelWorkbook.SheetIssue, out var ws));
            Assert.Equal(IssueHeaders, Enumerable.Range(1, 9).Select(c => ws.Cell(4, c).GetString()).ToArray());
        }
        var issue = StockDocumentExcelWorkbook.ParseImport(StockDocumentExcelKind.Issue, new MemoryStream(issueBytes));
        Assert.Empty(issue.Issues);
        Assert.True(issue.Rows.Count >= 40, $"Expected at least 40 issue rows, got {issue.Rows.Count}.");
        Assert.Contains(issue.Rows, row => row.Purpose == StockIssuePurpose.Procedure && row.ItemCode == "TH-001");
        Assert.Contains(issue.Rows, row => row.Purpose == StockIssuePurpose.Disposal && row.BatchNumber == "LO-3M-A2-1214");
        Assert.Contains(issue.Rows, row => row.ItemCode == "VT-PT-001" && row.BatchNumber is null);
    }

    [Fact]
    public void BuildExport_HasSummaryAndDetailSheetsWithTotals()
    {
        var itemId = Guid.NewGuid();
        var batchId = Guid.NewGuid();
        var createdAt = new DateTimeOffset(2026, 12, 19, 8, 0, 0, TimeSpan.FromHours(7));
        var doc = new StockDocument(
            Guid.NewGuid(), Guid.NewGuid(), "Chi nhánh Quận 1", StockDocumentKind.Receipt, StockDocumentStatus.Posted,
            null, null, null, "NCC A", "HD-01", "Ghi chú", Guid.NewGuid(), createdAt,
            null, null, null,
            [new StockDocumentLine(itemId, "VT-001", "Găng tay", "Hộp", batchId, "LO-01", new DateOnly(2027, 12, 19), 10, 15000m)],
            PostingDate: new DateOnly(2026, 12, 19), Paid: true);
        var generatedAt = new DateTimeOffset(2026, 12, 19, 9, 30, 0, TimeSpan.FromHours(7));

        var bytes = StockDocumentExcelWorkbook.BuildExport(StockDocumentKind.Receipt, "Chi nhánh Quận 1", [doc], generatedAt);

        using var wb = new XLWorkbook(new MemoryStream(bytes));
        Assert.True(wb.TryGetWorksheet("Tổng hợp", out var summary));
        Assert.True(wb.TryGetWorksheet("Chi tiết", out var detail));
        var title = string.Join(" ", Enumerable.Range(1, 3).Select(r => summary.Cell(r, 1).GetString()));
        Assert.Contains("DANH SÁCH PHIẾU NHẬP KHO", title);
        Assert.Contains("Chi nhánh Quận 1", title);
        Assert.Equal("NCC A", summary.Cell("E5").GetString());
        Assert.Equal("Đã thanh toán", summary.Cell("H5").GetString());
        Assert.Equal(150000, summary.Cell("J5").GetValue<decimal>());
        Assert.Contains("SUM(", summary.Cell("J6").FormulaA1);
        Assert.Equal("VT-001", detail.Cell("E5").GetString());
        Assert.Equal("LO-01", detail.Cell("H5").GetString());
        Assert.Equal(150000, detail.Cell("L5").GetValue<decimal>());
        Assert.Contains("SUM(", detail.Cell("L6").FormulaA1);
    }

    private static InventoryItem CreateItem(string code, string name, string unit, bool active = true)
    {
        var item = InventoryItem.Create(Guid.NewGuid(), code, name, "Vật tư", unit, 0, null, DateTimeOffset.UtcNow).Value!;
        if (!active && item.Update(name, "Vật tư", unit, 0, null, false, DateTimeOffset.UtcNow).IsFailure)
            throw new InvalidOperationException("Cannot deactivate test item.");
        return item;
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
        if (values.Length == 1 && values[0] is string[] headers)
        {
            for (var i = 0; i < headers.Length; i++) ws.Cell(row, i + 1).Value = headers[i];
            return;
        }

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
                case decimal number:
                    ws.Cell(row, i + 1).Value = number;
                    break;
                default:
                    ws.Cell(row, i + 1).Value = values[i]!.ToString();
                    break;
            }
        }
    }
}
