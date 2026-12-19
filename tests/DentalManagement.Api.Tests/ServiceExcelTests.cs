using ClosedXML.Excel;
using DentalManagement.Api.Services;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Catalog;
using Xunit;

namespace DentalManagement.Api.Tests;

public class ServiceExcelTests
{
    [Fact]
    public void Template_HasSampleServices_AndIsParseable()
    {
        var bytes = ServiceExcelWorkbook.BuildTemplate();
        using var wb = new XLWorkbook(new MemoryStream(bytes));
        Assert.Contains(ServiceExcelWorkbook.SheetServices, wb.Worksheets.Select(s => s.Name));
        var ws = wb.Worksheet(ServiceExcelWorkbook.SheetServices);
        Assert.Equal("Mã dịch vụ", ws.Cell(4, 1).GetString());
        Assert.Equal("Tên dịch vụ", ws.Cell(4, 2).GetString());

        var parsed = ServiceExcelWorkbook.ParseImport(new MemoryStream(bytes));
        Assert.Empty(parsed.Issues);
        Assert.True(parsed.Rows.Count >= 50);
        var first = Assert.Single(parsed.Rows, row => row.Code == "KHAM-TQ");
        Assert.Equal("Khám tổng quát", first.Name);
        Assert.Equal("Khám & tư vấn", first.Category);
        Assert.Equal(150000m, first.UnitPrice);
        Assert.Equal(30, first.DurationMinutes);
        Assert.True(first.IsActive);
    }

    [Fact]
    public void ParseImport_AcceptsFlexibleHeader_AndReportsRowErrors()
    {
        using var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("Dịch vụ");
        string[] headers = ["Mã", "Tên dịch vụ", "Nhóm", "ĐVT", "Đơn giá", "Thời gian", "Mô tả", "Trạng thái"];
        for (var i = 0; i < headers.Length; i++) ws.Cell(1, i + 1).Value = headers[i];
        ws.Cell(2, 1).Value = "DV-01"; ws.Cell(2, 2).Value = "Trám răng"; ws.Cell(2, 3).Value = "Trám răng";
        ws.Cell(2, 4).Value = "răng"; ws.Cell(2, 5).Value = 300000; ws.Cell(2, 6).Value = 25; ws.Cell(2, 8).Value = "Tạm ngưng";
        ws.Cell(3, 1).Value = "DV-02"; ws.Cell(3, 2).Value = ""; ws.Cell(3, 5).Value = -1; ws.Cell(3, 6).Value = 0; ws.Cell(3, 8).Value = "Sai";
        using var stream = new MemoryStream();
        wb.SaveAs(stream);
        var parsed = ServiceExcelWorkbook.ParseImport(new MemoryStream(stream.ToArray()));
        var valid = Assert.Single(parsed.Rows);
        Assert.Equal("DV-01", valid.Code);
        Assert.False(valid.IsActive);
        var issue = Assert.Single(parsed.Issues);
        Assert.Equal(3, issue.Row);
        Assert.Contains("Tên dịch vụ", issue.Message);
        Assert.Contains("Đơn giá", issue.Message);
        Assert.Contains("Thời gian", issue.Message);
        Assert.Contains("Trạng thái", issue.Message);
    }

    [Fact]
    public async Task Import_ValidatesAllBeforeWriting_ThenUpsertsAndCreatesCategories()
    {
        var existingCategory = new ServiceCategory(Guid.NewGuid(), "Khám & tư vấn");
        var existingService = new DentalService(Guid.NewGuid(), "KHAM-TQ", "Khám cũ", 100000m,
            existingCategory.Id, existingCategory.Name, "lần", 20);
        var services = new FakeServiceRepository([existingService]);
        var categories = new FakeCategoryRepository([existingCategory]);
        var audit = new FakeAuditRepository();
        var excel = BuildService(services, categories, audit);

        // Invalid file: one bad row -> no writes at all.
        var bad = BuildWorkbookBytes([
            ("DV-OK", "Dịch vụ tốt", "Nhóm mới", "lần", 100000, 15, "Đang áp dụng"),
            ("DV-BAD", "", "Nhóm mới", "lần", -5, 0, "Sai")
        ]);
        var badResult = await excel.ImportAsync(new MemoryStream(bad), CancellationToken.None);
        Assert.True(badResult.IsSuccess);
        Assert.Equal(0, badResult.Value!.Imported);
        Assert.True(badResult.Value.Errors.Count > 0);
        Assert.Single(services.Items);
        Assert.Single(categories.Items);

        // Valid template: existing code updated, new rows created, missing categories created.
        var template = ServiceExcelWorkbook.BuildTemplate();
        var result = await excel.ImportAsync(new MemoryStream(template), CancellationToken.None);
        Assert.True(result.IsSuccess, result.Error?.Message);
        Assert.True(result.Value!.Imported >= 50);
        Assert.Empty(result.Value.Errors);
        Assert.Equal(150000m, services.Items.Single(s => s.Code == "KHAM-TQ").UnitPrice);
        Assert.Contains(services.Items, s => s.Code == "TRAM-COMP");
        Assert.Contains(categories.Items, c => c.Name == "Implant");
        Assert.Contains(categories.Items, c => c.Name == "Khám & tư vấn");
        Assert.Equal(1, categories.Items.Count(c => c.Name == "Khám & tư vấn"));
        Assert.Single(audit.Entries);
        Assert.Equal("service.import", audit.Entries[0].Operation);
    }

    private static ServiceExcelService BuildService(FakeServiceRepository services, FakeCategoryRepository categories,
        FakeAuditRepository audit) =>
        new(services, categories, new PassThroughTx(), audit, new FakeCurrentUser(), new FixedClock(new DateTimeOffset(2026, 12, 19, 3, 0, 0, TimeSpan.Zero)));

    private static byte[] BuildWorkbookBytes(IEnumerable<(string Code, string Name, string Category, string Unit, decimal Price, int Minutes, string Status)> rows)
    {
        using var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("Dịch vụ");
        string[] headers = ["Mã dịch vụ", "Tên dịch vụ", "Nhóm dịch vụ", "Đơn vị", "Đơn giá", "Thời gian (phút)", "Mô tả", "Trạng thái"];
        for (var i = 0; i < headers.Length; i++) ws.Cell(1, i + 1).Value = headers[i];
        var row = 2;
        foreach (var item in rows)
        {
            ws.Cell(row, 1).Value = item.Code;
            ws.Cell(row, 2).Value = item.Name;
            ws.Cell(row, 3).Value = item.Category;
            ws.Cell(row, 4).Value = item.Unit;
            ws.Cell(row, 5).Value = item.Price;
            ws.Cell(row, 6).Value = item.Minutes;
            ws.Cell(row, 8).Value = item.Status;
            row++;
        }
        using var stream = new MemoryStream();
        wb.SaveAs(stream);
        return stream.ToArray();
    }

    private sealed class PassThroughTx : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);
    }

    private sealed class FixedClock(DateTimeOffset now) : IClock
    {
        public DateTimeOffset UtcNow { get; } = now;
    }

    private sealed class FakeCurrentUser : ICurrentUser
    {
        public Guid? UserId { get; } = Guid.NewGuid();
        public string? Email => "test@example.test";
        public Guid? ClinicId { get; } = Guid.NewGuid();
        public bool IsAuthenticated => true;
        public IReadOnlyList<string> Roles => ["SuperAdmin"];
        public IReadOnlyList<string> Permissions => [];
        public bool HasPermission(string permission) => true;
    }

    private sealed class FakeAuditRepository : IAuditRepository
    {
        public List<AuditEntry> Entries { get; } = [];
        public Task AppendAsync(AuditEntry entry, CancellationToken ct) { Entries.Add(entry); return Task.CompletedTask; }
        public Task<PagedResult<AuditEntry>> ListAsync(PagedQuery page, Guid? actorId, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct, Guid? clinicId = null, IReadOnlyCollection<Guid>? clinicActorIds = null) =>
            Task.FromResult(new PagedResult<AuditEntry>(Entries, 1, 20, Entries.Count));
        public Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<SecurityAuditAlert>>([]);
    }

    private sealed class FakeCategoryRepository(IEnumerable<ServiceCategory> initial) : IServiceCategoryRepository
    {
        public List<ServiceCategory> Items { get; } = [.. initial];
        public Task<ServiceCategory?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(Items.FirstOrDefault(c => c.Id == id));
        public Task<IReadOnlyList<ServiceCategory>> GetAllAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<ServiceCategory>>(Items.ToList());
        public Task<bool> CategoryNameExistsAsync(string name, Guid? excludingId, CancellationToken ct) =>
            Task.FromResult(Items.Any(c => c.Name.Equals(name.Trim(), StringComparison.OrdinalIgnoreCase) && c.Id != excludingId));
        public Task AddAsync(ServiceCategory category, CancellationToken ct) { Items.Add(category); return Task.CompletedTask; }
        public Task ReplaceAsync(ServiceCategory category, CancellationToken ct)
        {
            var index = Items.FindIndex(c => c.Id == category.Id);
            if (index >= 0) Items[index] = category;
            return Task.CompletedTask;
        }
        public Task DeleteAsync(Guid id, CancellationToken ct) { Items.RemoveAll(c => c.Id == id); return Task.CompletedTask; }
    }

    private sealed class FakeServiceRepository(IEnumerable<DentalService> initial) : IServiceRepository
    {
        public List<DentalService> Items { get; } = [.. initial];
        public Task<DentalService?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(Items.FirstOrDefault(s => s.Id == id));
        public Task<DentalService?> GetByCodeAsync(string code, CancellationToken ct) =>
            Task.FromResult(Items.FirstOrDefault(s => s.Code.Equals(code.Trim(), StringComparison.OrdinalIgnoreCase)));
        public Task<bool> ServiceCodeExistsAsync(string code, Guid? excludingId, CancellationToken ct) =>
            Task.FromResult(Items.Any(s => s.Code.Equals(code.Trim(), StringComparison.OrdinalIgnoreCase) && s.Id != excludingId));
        public Task<PagedResult<DentalService>> SearchAsync(string? searchTerm, Guid? categoryId, bool? isActive, PagedQuery pagedQuery, CancellationToken ct) =>
            Task.FromResult(new PagedResult<DentalService>(Items, 1, 20, Items.Count));
        public Task<IReadOnlyList<DentalService>> GetAllActiveAsync(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<DentalService>>(Items.Where(s => s.IsActive).ToList());
        public Task<IReadOnlyList<DentalService>> GetAllAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<DentalService>>(Items.ToList());
        public Task AddAsync(DentalService service, CancellationToken ct) { Items.Add(service); return Task.CompletedTask; }
        public Task ReplaceAsync(DentalService service, CancellationToken ct)
        {
            var index = Items.FindIndex(s => s.Id == service.Id);
            if (index >= 0) Items[index] = service;
            return Task.CompletedTask;
        }
        public Task DeleteAsync(Guid id, CancellationToken ct) { Items.RemoveAll(s => s.Id == id); return Task.CompletedTask; }
    }
}
