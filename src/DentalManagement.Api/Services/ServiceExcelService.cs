using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Catalog.Common;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Catalog;
using DentalManagement.Domain.Common;

namespace DentalManagement.Api.Services;

public sealed record ServiceImportResult(
    int TotalRows,
    int Imported,
    int Skipped,
    IReadOnlyList<ServiceImportIssue> Errors);

public sealed class ServiceExcelService(
    IServiceRepository services,
    IServiceCategoryRepository categories,
    ITransactionRunner transactions,
    IAuditRepository audit,
    ICurrentUser current,
    IClock clock)
{
    public const string XlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string TemplateFileName = "mau-danh-sach-dich-vu-nha-khoa.xlsx";

    public byte[] GetTemplate() => ServiceExcelWorkbook.BuildTemplate();

    public async Task<Result<(byte[] Content, string FileName)>> ExportAsync(
        string? search, Guid? categoryId, bool? isActive, CancellationToken ct)
    {
        var all = await services.GetAllAsync(ct);
        var term = search?.Trim();
        var filtered = all
            .Where(s => string.IsNullOrWhiteSpace(term)
                || s.Name.Contains(term, StringComparison.OrdinalIgnoreCase)
                || s.Code.Contains(term, StringComparison.OrdinalIgnoreCase))
            .Where(s => !categoryId.HasValue || s.CategoryId == categoryId.Value)
            .Where(s => !isActive.HasValue || s.IsActive == isActive.Value)
            .ToList();

        var localNow = clock.UtcNow.ToOffset(TimeSpan.FromHours(7));
        var content = ServiceExcelWorkbook.BuildExport(filtered.Select(CatalogDtoMapper.ToDto).ToList(), localNow);
        await audit.AppendAsync(new AuditEntry(
            Guid.NewGuid(), clock.UtcNow, current.UserId ?? Guid.Empty, null,
            "service.export", "service", null, null, null,
            JsonSerializer.Serialize(new { Count = filtered.Count, Search = term, CategoryId = categoryId, IsActive = isActive }),
            current.ClinicId), ct);
        return Result<(byte[] Content, string FileName)>.Success(
            (content, $"bang-gia-dich-vu-{localNow:yyyyMMdd}.xlsx"));
    }

    public async Task<Result<ServiceImportResult>> ImportAsync(Stream xlsx, CancellationToken ct)
    {
        if (xlsx.CanSeek && xlsx.Length == 0)
            return Result<ServiceImportResult>.Failure("service.import_invalid_file", "Tệp không có dữ liệu.");

        ServiceImportParseResult parsed;
        try
        {
            parsed = ServiceExcelWorkbook.ParseImport(xlsx);
        }
        catch (InvalidDataException ex)
        {
            return Result<ServiceImportResult>.Failure("service.import_invalid_file", ex.Message);
        }

        if (parsed.TotalRows == 0)
            return Result<ServiceImportResult>.Failure("service.import_invalid_file", "Tệp không có dòng dữ liệu.");

        var issues = new List<ServiceImportIssue>(parsed.Issues);
        var seenCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var validRows = new List<ServiceImportRow>();

        foreach (var row in parsed.Rows)
        {
            var code = row.Code.Trim().ToUpperInvariant();
            var rowErrors = new List<string>();
            if (code.Length == 0) rowErrors.Add("Mã dịch vụ không được để trống.");
            else if (code.Length > 50) rowErrors.Add("Mã dịch vụ tối đa 50 ký tự.");
            if (code.Length > 0 && !seenCodes.Add(code))
                rowErrors.Add($"Mã dịch vụ '{code}' bị trùng trong tệp.");
            if (string.IsNullOrWhiteSpace(row.Name)) rowErrors.Add("Tên dịch vụ không được để trống.");
            else if (row.Name.Trim().Length > 255) rowErrors.Add("Tên dịch vụ tối đa 255 ký tự.");
            if (row.Category.Trim().Length > 150) rowErrors.Add("Tên nhóm dịch vụ tối đa 150 ký tự.");
            if (row.Unit.Trim().Length > 50) rowErrors.Add("Đơn vị tối đa 50 ký tự.");
            if (row.Description is { Length: > 1000 }) rowErrors.Add("Mô tả tối đa 1.000 ký tự.");
            if (row.UnitPrice < 0) rowErrors.Add("Đơn giá không được âm.");
            if (row.DurationMinutes is <= 0) rowErrors.Add("Thời gian thực hiện phải lớn hơn 0 phút.");

            if (rowErrors.Count > 0)
            {
                issues.Add(new ServiceImportIssue(row.RowNumber, code.Length == 0 ? null : code, string.Join(" ", rowErrors)));
                continue;
            }
            validRows.Add(row with { Code = code });
        }

        if (issues.Count > 0)
        {
            var ordered = issues.OrderBy(issue => issue.Row).ThenBy(issue => issue.Code, StringComparer.OrdinalIgnoreCase).ToArray();
            return Result<ServiceImportResult>.Success(
                new ServiceImportResult(parsed.TotalRows, 0, ordered.Length, ordered));
        }

        var existingCategories = await categories.GetAllAsync(ct);
        var existingServices = await services.GetAllAsync(ct);

        return await transactions.ExecuteAsync(async token =>
        {
            var categoryByName = new Dictionary<string, ServiceCategory>(StringComparer.OrdinalIgnoreCase);
            foreach (var category in existingCategories)
                categoryByName.TryAdd(category.Name.Trim(), category);
            var serviceByCode = new Dictionary<string, DentalService>(StringComparer.OrdinalIgnoreCase);
            foreach (var service in existingServices)
                serviceByCode.TryAdd(service.Code.Trim(), service);

            var created = 0;
            var updated = 0;
            foreach (var row in validRows)
            {
                ServiceCategory? category = null;
                var categoryName = row.Category.Trim();
                if (categoryName.Length > 0 && !categoryByName.TryGetValue(categoryName, out category))
                {
                    category = new ServiceCategory(Guid.NewGuid(), categoryName);
                    await categories.AddAsync(category, token);
                    categoryByName[categoryName] = category;
                }

                var unit = NullIfBlank(row.Unit);
                var description = row.Description?.Trim();
                if (description?.Length == 0) description = null;

                if (serviceByCode.TryGetValue(row.Code, out var existing))
                {
                    EnsureSuccess(existing.UpdatePrice(row.UnitPrice));
                    EnsureSuccess(existing.UpdateDetails(row.Name.Trim(), category?.Id, category?.Name, unit, row.DurationMinutes, description));
                    if (row.IsActive && !existing.IsActive) EnsureSuccess(existing.Activate());
                    else if (!row.IsActive && existing.IsActive) EnsureSuccess(existing.Deactivate());
                    await services.ReplaceAsync(existing, token);
                    updated++;
                }
                else
                {
                    var service = new DentalService(Guid.NewGuid(), row.Code, row.Name.Trim(), row.UnitPrice,
                        category?.Id, category?.Name, unit, row.DurationMinutes, description, row.IsActive);
                    await services.AddAsync(service, token);
                    serviceByCode[row.Code] = service;
                    created++;
                }
            }

            await audit.AppendAsync(new AuditEntry(
                Guid.NewGuid(), clock.UtcNow, current.UserId ?? Guid.Empty, null,
                "service.import", "service", null, null, null,
                JsonSerializer.Serialize(new { TotalRows = parsed.TotalRows, Created = created, Updated = updated }),
                current.ClinicId), token);

            return Result<ServiceImportResult>.Success(
                new ServiceImportResult(parsed.TotalRows, created + updated, 0, []));
        }, ct);
    }

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static void EnsureSuccess(Result result)
    {
        if (result.IsFailure)
            throw new InvalidOperationException(result.Error?.Message ?? "Dữ liệu dịch vụ không hợp lệ.");
    }
}
