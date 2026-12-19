using System.Globalization;
using System.Text;
using ClosedXML.Excel;
using DentalManagement.Application.Catalog.Common;

namespace DentalManagement.Api.Services;

public sealed record ServiceImportRow(
    int RowNumber,
    string Code,
    string Name,
    string Category,
    string Unit,
    decimal UnitPrice,
    int? DurationMinutes,
    string? Description,
    bool IsActive);

public sealed record ServiceImportIssue(int Row, string? Code, string Message);

public sealed record ServiceImportParseResult(
    IReadOnlyList<ServiceImportRow> Rows,
    IReadOnlyList<ServiceImportIssue> Issues,
    int TotalRows);

public static class ServiceExcelWorkbook
{
    public const string SheetServices = "Dịch vụ";
    public const string SheetGuide = "Hướng dẫn";

    private const int HeaderRow = 4;
    private const int FirstDataRow = 5;
    private const int MaxImportRows = 1000;

    private static readonly XLColor BrandTeal = XLColor.FromHtml("#0E6B6B");
    private static readonly XLColor BrandTealLight = XLColor.FromHtml("#E6F2F2");
    private static readonly XLColor BorderGrey = XLColor.FromHtml("#D9DEE3");
    private static readonly XLColor ZebraFill = XLColor.FromHtml("#F6F8F8");
    private static readonly XLColor MutedText = XLColor.FromHtml("#5B6770");
    private static readonly XLColor White = XLColor.FromHtml("#FFFFFF");

    private static readonly string[] TemplateHeaders =
    [
        "Mã dịch vụ", "Tên dịch vụ", "Nhóm dịch vụ", "Đơn vị",
        "Đơn giá", "Thời gian (phút)", "Mô tả", "Trạng thái"
    ];

    private static readonly string[] ExportHeaders =
    [
        "STT", "Mã dịch vụ", "Tên dịch vụ", "Nhóm dịch vụ", "Đơn vị",
        "Đơn giá", "Thời gian (phút)", "Mô tả", "Trạng thái", "Cập nhật"
    ];

    private sealed record SampleService(string Code, string Name, string Category, string Unit, decimal Price, int Minutes);

    private static readonly SampleService[] SampleServices =
    [
        new("KHAM-TQ", "Khám tổng quát", "Khám & tư vấn", "lần", 150000, 30),
        new("KHAM-CK", "Khám chuyên khoa", "Khám & tư vấn", "lần", 200000, 30),
        new("KHAM-TD", "Khám tái điều trị", "Khám & tư vấn", "lần", 100000, 20),
        new("KHAM-CB", "Khám cấp cứu", "Khám & tư vấn", "lần", 250000, 30),
        new("XQ-PANO", "X-quang Panorama", "Chẩn đoán hình ảnh", "phim", 300000, 15),
        new("XQ-CB", "X-quang cận chóp", "Chẩn đoán hình ảnh", "phim", 100000, 10),
        new("XQ-BITE", "X-quang cắn", "Chẩn đoán hình ảnh", "phim", 120000, 10),
        new("CT-CBCT", "CT Cone Beam 1 cung", "Chẩn đoán hình ảnh", "lần", 900000, 20),
        new("CT-CBCT2", "CT Cone Beam 2 hàm", "Chẩn đoán hình ảnh", "lần", 1500000, 30),
        new("SCAN-RANG", "Quét dấu răng số hóa", "Chẩn đoán hình ảnh", "hàm", 500000, 15),
        new("VS-TQ", "Cạo vôi răng và đánh bóng 2 hàm", "Vệ sinh & dự phòng", "lần", 250000, 30),
        new("VS-TRE", "Cạo vôi và bôi Fluor trẻ em", "Vệ sinh & dự phòng", "lần", 150000, 20),
        new("FLUOR-VECNI", "Bôi Fluor vecni", "Vệ sinh & dự phòng", "răng", 200000, 15),
        new("TRAM-SEAL", "Hàn răng phòng ngừa Sealant", "Vệ sinh & dự phòng", "răng", 150000, 15),
        new("TRAM-GIC", "Trám răng GIC", "Trám răng", "răng", 200000, 20),
        new("TRAM-COMP", "Trám răng composite thường", "Trám răng", "răng", 300000, 25),
        new("TRAM-COMPTM", "Trám răng composite thẩm mỹ", "Trám răng", "răng", 500000, 30),
        new("TRAM-LAI", "Trám lại răng cũ", "Trám răng", "răng", 400000, 25),
        new("TRAM-SUA", "Trám răng sữa", "Trám răng", "răng", 150000, 20),
        new("NOI-1CH", "Điều trị tủy răng 1 chân", "Nội nha", "răng", 1500000, 60),
        new("NOI-2CH", "Điều trị tủy răng 2 chân", "Nội nha", "răng", 2500000, 90),
        new("NOI-3CH", "Điều trị tủy răng 3 chân", "Nội nha", "răng", 3500000, 120),
        new("NOI-SUA", "Điều trị tủy răng sữa", "Nội nha", "răng", 800000, 45),
        new("NOI-LAI", "Điều trị tủy lại", "Nội nha", "răng", 2000000, 90),
        new("NOI-CHOT", "Đặt chốt lấy tủy", "Nội nha", "răng", 500000, 30),
        new("NHO-SUA", "Nhổ răng sữa", "Nhổ răng & tiểu phẫu", "răng", 100000, 15),
        new("NHO-THUONG", "Nhổ răng vĩnh viễn thường", "Nhổ răng & tiểu phẫu", "răng", 250000, 20),
        new("NHO-CHAN", "Nhổ chân răng còn lại", "Nhổ răng & tiểu phẫu", "răng", 500000, 25),
        new("NHO-3CH", "Nhổ răng khôn mọc thẳng", "Nhổ răng & tiểu phẫu", "răng", 1200000, 30),
        new("NHO-3CH-PT", "Nhổ răng khôn tiểu phẫu", "Nhổ răng & tiểu phẫu", "răng", 2000000, 45),
        new("NHO-3CH-LE", "Nhổ răng khôn lệch toàn bộ", "Nhổ răng & tiểu phẫu", "răng", 2500000, 60),
        new("TIEU-LOI", "Cắt lợi trùm", "Nhổ răng & tiểu phẫu", "răng", 1000000, 30),
        new("SUY-KL", "Mão sứ kim loại", "Phục hình", "răng", 1500000, 60),
        new("SUY-ZR", "Mão sứ Zirconia", "Phục hình", "răng", 3000000, 60),
        new("SUY-EMAX", "Mão sứ Emax", "Phục hình", "răng", 3500000, 60),
        new("CAU-KL", "Cầu sứ kim loại 3 đơn vị", "Phục hình", "ca", 4500000, 90),
        new("CAU-ZR", "Cầu sứ Zirconia 3 đơn vị", "Phục hình", "ca", 8000000, 90),
        new("VENEER", "Mặt dán sứ Veneer", "Phục hình", "răng", 4000000, 60),
        new("CUIGIA", "Cùi giả chụp mão", "Phục hình", "răng", 500000, 20),
        new("TH-TL", "Hàm tháo lắp nhựa", "Phục hình", "hàm", 1500000, 60),
        new("TH-TITAN", "Hàm tháo lắp Titan", "Phục hình", "hàm", 8000000, 60),
        new("IMPLANT-TT", "Trụ Implant phổ thông", "Implant", "trụ", 15000000, 90),
        new("IMPLANT-CN", "Trụ Implant cao cấp", "Implant", "trụ", 25000000, 90),
        new("IMPLANT-MAO", "Mão sứ trên Implant", "Implant", "răng", 4000000, 60),
        new("IMPLANT-GX", "Ghép xương nhân tạo", "Implant", "ca", 3000000, 45),
        new("IMPLANT-XH", "Nâng xoang hở", "Implant", "ca", 5000000, 60),
        new("IMPLANT-XK", "Nâng xoang kín", "Implant", "ca", 3000000, 45),
        new("CN-NIENG-KL", "Niềng răng mắc cài kim loại", "Chỉnh nha", "hàm", 30000000, 60),
        new("CN-NIENG-SU", "Niềng răng mắc cài sứ", "Chỉnh nha", "hàm", 40000000, 60),
        new("CN-NIENG-TK", "Niềng răng mắc cài tự khóa", "Chỉnh nha", "hàm", 45000000, 60),
        new("CN-KHAY", "Khay trong suốt", "Chỉnh nha", "hàm", 80000000, 60),
        new("CN-DUYTRI", "Hàm duy trì sau điều trị", "Chỉnh nha", "hàm", 1500000, 20),
        new("CN-KHAM", "Khám và chụp hồ sơ chỉnh nha", "Chỉnh nha", "ca", 500000, 30),
        new("NC-DIEUTRI", "Điều trị viêm nha chu 1 vùng", "Nha chu", "ca", 1000000, 45),
        new("NC-LATVAT", "Tiểu phẫu lật vạt 1 vùng", "Nha chu", "ca", 1500000, 45),
        new("TM-TAYTRANG", "Tẩy trắng răng tại ghế", "Thẩm mỹ", "lần", 3000000, 60),
        new("TM-TAYTRANG-NHA", "Tẩy trắng răng tại nhà", "Thẩm mỹ", "bộ", 1500000, 15)
    ];

    public static byte[] BuildTemplate()
    {
        using var workbook = new XLWorkbook();
        var ws = workbook.AddWorksheet(SheetServices);
        var guide = workbook.AddWorksheet(SheetGuide);
        WriteTitle(ws, 8, "MẪU DANH SÁCH DỊCH VỤ NHA KHOA", "Điền hoặc sửa danh sách bên dưới rồi lưu dạng .xlsx để nhập vào hệ thống.");
        WriteHeader(ws, TemplateHeaders);
        for (var i = 0; i < SampleServices.Length; i++)
        {
            var sample = SampleServices[i];
            var row = FirstDataRow + i;
            ws.Cell(row, 1).Value = sample.Code;
            ws.Cell(row, 2).Value = sample.Name;
            ws.Cell(row, 3).Value = sample.Category;
            ws.Cell(row, 4).Value = sample.Unit;
            ws.Cell(row, 5).Value = sample.Price;
            ws.Cell(row, 6).Value = sample.Minutes;
            ws.Cell(row, 7).Value = string.Empty;
            ws.Cell(row, 8).Value = "Đang áp dụng";
            StyleDataRow(ws, row, 8, i % 2 == 1);
            ws.Cell(row, 5).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 6).Style.NumberFormat.Format = "#,##0";
        }
        ws.Column(1).Width = 18;
        ws.Column(2).Width = 36;
        ws.Column(3).Width = 24;
        ws.Column(4).Width = 10;
        ws.Column(5).Width = 14;
        ws.Column(6).Width = 18;
        ws.Column(7).Width = 32;
        ws.Column(8).Width = 16;
        ws.SheetView.FreezeRows(HeaderRow);

        BuildGuide(guide);
        ws.SetTabActive();
        ws.SetTabSelected();
        return Save(workbook);
    }

    public static byte[] BuildExport(IReadOnlyList<DentalServiceDto> services, DateTimeOffset generatedAt)
    {
        using var workbook = new XLWorkbook();
        var ws = workbook.AddWorksheet(SheetServices);
        WriteTitle(ws, 10, "BẢNG GIÁ DỊCH VỤ NHA KHOA",
            $"Xuất lúc {generatedAt.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)} · {services.Count} dịch vụ");
        WriteHeader(ws, ExportHeaders);
        for (var i = 0; i < services.Count; i++)
        {
            var service = services[i];
            var row = FirstDataRow + i;
            ws.Cell(row, 1).Value = i + 1;
            ws.Cell(row, 2).Value = service.Code;
            ws.Cell(row, 3).Value = service.Name;
            ws.Cell(row, 4).Value = service.CategoryName ?? string.Empty;
            ws.Cell(row, 5).Value = service.Unit ?? string.Empty;
            ws.Cell(row, 6).Value = service.UnitPrice;
            if (service.EstimatedDurationMinutes.HasValue)
                ws.Cell(row, 7).Value = service.EstimatedDurationMinutes.Value;
            ws.Cell(row, 8).Value = service.Description ?? string.Empty;
            ws.Cell(row, 9).Value = service.IsActive ? "Đang áp dụng" : "Tạm ngưng";
            ws.Cell(row, 10).Value = service.UpdatedAt.ToOffset(TimeSpan.FromHours(7)).DateTime;
            ws.Cell(row, 10).Style.DateFormat.Format = "dd/MM/yyyy HH:mm";
            StyleDataRow(ws, row, 10, i % 2 == 1);
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 7).Style.NumberFormat.Format = "#,##0";
        }
        ws.Column(1).Width = 7;
        ws.Column(2).Width = 18;
        ws.Column(3).Width = 36;
        ws.Column(4).Width = 24;
        ws.Column(5).Width = 10;
        ws.Column(6).Width = 14;
        ws.Column(7).Width = 18;
        ws.Column(8).Width = 32;
        ws.Column(9).Width = 16;
        ws.Column(10).Width = 18;
        ws.SheetView.FreezeRows(HeaderRow);
        return Save(workbook);
    }

    public static ServiceImportParseResult ParseImport(Stream xlsx)
    {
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
            IXLWorksheet? sheet = null;
            var headerRow = 0;
            foreach (var candidate in workbook.Worksheets.OrderByDescending(w => w.Name.Equals(SheetServices, StringComparison.OrdinalIgnoreCase)))
            {
                var found = FindHeaderRow(candidate, out var columns);
                if (found > 0 && columns is not null)
                {
                    sheet = candidate;
                    headerRow = found;
                    break;
                }
            }
            if (sheet is null)
                throw new InvalidDataException("Tệp không có cột 'Mã dịch vụ' và 'Tên dịch vụ'.");

            var cols = FindHeaderRow(sheet, out var foundColumns) == headerRow ? foundColumns! : null;
            if (cols is null) throw new InvalidDataException("Tệp không có cột 'Mã dịch vụ' và 'Tên dịch vụ'.");

            var rows = new List<ServiceImportRow>();
            var issues = new List<ServiceImportIssue>();
            var lastRow = sheet.LastRowUsed()?.RowNumber() ?? headerRow;
            var totalRows = 0;
            for (var rowNumber = headerRow + 1; rowNumber <= lastRow; rowNumber++)
            {
                var row = sheet.Row(rowNumber);
                var code = Text(row.Cell(cols.Code));
                var name = Text(row.Cell(cols.Name));
                var category = cols.Category == 0 ? "" : Text(row.Cell(cols.Category));
                var unit = cols.Unit == 0 ? "" : Text(row.Cell(cols.Unit));
                var description = cols.Description == 0 ? "" : Text(row.Cell(cols.Description));
                var statusText = cols.Status == 0 ? "" : Text(row.Cell(cols.Status));
                var priceCell = cols.Price == 0 ? null : row.Cell(cols.Price);
                var durationCell = cols.Duration == 0 ? null : row.Cell(cols.Duration);

                if (string.IsNullOrWhiteSpace(code) && string.IsNullOrWhiteSpace(name) &&
                    string.IsNullOrWhiteSpace(category) && string.IsNullOrWhiteSpace(unit) &&
                    string.IsNullOrWhiteSpace(description) && string.IsNullOrWhiteSpace(statusText) &&
                    (priceCell is null || priceCell.IsEmpty()) && (durationCell is null || durationCell.IsEmpty()))
                    continue;

                totalRows++;
                if (totalRows > MaxImportRows)
                    throw new InvalidDataException("Tệp vượt quá 1.000 dòng dữ liệu.");

                var rowErrors = new List<string>();
                if (code.Length == 0) rowErrors.Add("Mã dịch vụ không được để trống.");
                else if (code.Length > 50) rowErrors.Add("Mã dịch vụ tối đa 50 ký tự.");
                if (name.Length == 0) rowErrors.Add("Tên dịch vụ không được để trống.");
                else if (name.Length > 255) rowErrors.Add("Tên dịch vụ tối đa 255 ký tự.");
                if (category.Length > 150) rowErrors.Add("Tên nhóm dịch vụ tối đa 150 ký tự.");
                if (unit.Length > 50) rowErrors.Add("Đơn vị tối đa 50 ký tự.");
                if (description.Length > 1000) rowErrors.Add("Mô tả tối đa 1.000 ký tự.");

                decimal price = 0;
                if (priceCell is null || priceCell.IsEmpty())
                    rowErrors.Add("Đơn giá không được để trống.");
                else if (!TryDecimal(priceCell, out price) || price < 0)
                    rowErrors.Add("Đơn giá phải là số không âm.");

                int? duration = null;
                if (durationCell is not null && !durationCell.IsEmpty())
                {
                    if (!TryInteger(durationCell, out var minutes) || minutes <= 0)
                        rowErrors.Add("Thời gian thực hiện phải là số nguyên lớn hơn 0 hoặc để trống.");
                    else
                        duration = minutes;
                }

                var active = true;
                if (!string.IsNullOrWhiteSpace(statusText))
                {
                    var normalized = Normalize(statusText);
                    if (normalized is "dang ap dung" or "active" or "true" or "1" or "co" or "hoat dong")
                        active = true;
                    else if (normalized is "tam ngung" or "inactive" or "false" or "0" or "khong" or "ngung ap dung")
                        active = false;
                    else
                        rowErrors.Add("Trạng thái chỉ nhận 'Đang áp dụng' hoặc 'Tạm ngưng'.");
                }

                if (rowErrors.Count > 0)
                {
                    issues.Add(new ServiceImportIssue(rowNumber, code.Length == 0 ? null : code, string.Join(" ", rowErrors)));
                    continue;
                }

                rows.Add(new ServiceImportRow(
                    rowNumber, code, name, category, unit, price, duration,
                    description.Length == 0 ? null : description, active));
            }

            return new ServiceImportParseResult(rows, issues, totalRows);
        }
    }

    private sealed record Columns(int Code, int Name, int Category, int Unit, int Price, int Duration, int Description, int Status);

    private static int FindHeaderRow(IXLWorksheet sheet, out Columns? columns)
    {
        columns = null;
        var lastColumn = sheet.LastColumnUsed()?.ColumnNumber() ?? 0;
        if (lastColumn == 0) return 0;
        var maxRow = Math.Min(Math.Max(sheet.LastRowUsed()?.RowNumber() ?? 0, 1), 10);
        for (var row = 1; row <= maxRow; row++)
        {
            int code = 0, name = 0, category = 0, unit = 0, price = 0, duration = 0, description = 0, status = 0;
            for (var col = 1; col <= lastColumn; col++)
            {
                var header = Normalize(sheet.Cell(row, col).GetString());
                if (header.Length == 0) continue;
                if (code == 0 && header is "ma" or "ma dich vu") code = col;
                else if (name == 0 && header is "ten" or "ten dich vu") name = col;
                else if (category == 0 && header is "nhom" or "nhom dich vu") category = col;
                else if (unit == 0 && header is "don vi" or "don vi tinh" or "dvt") unit = col;
                else if (price == 0 && header is "don gia" or "gia") price = col;
                else if (duration == 0 && header.StartsWith("thoi gian")) duration = col;
                else if (description == 0 && header is "mo ta") description = col;
                else if (status == 0 && header is "trang thai") status = col;
            }
            if (code > 0 && name > 0)
            {
                columns = new Columns(code, name, category, unit, price, duration, description, status);
                return row;
            }
        }
        return 0;
    }

    private static string Text(IXLCell cell)
    {
        if (cell.IsEmpty()) return string.Empty;
        return cell.DataType == XLDataType.Text ? cell.GetString().Trim() : cell.GetFormattedString().Trim();
    }

    private static bool TryDecimal(IXLCell cell, out decimal value)
    {
        value = 0;
        if (cell.DataType == XLDataType.Number)
        {
            try { value = cell.GetValue<decimal>(); return true; }
            catch { return false; }
        }
        var text = cell.GetString().Trim();
        return decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out value)
            || decimal.TryParse(text, NumberStyles.Number, CultureInfo.GetCultureInfo("vi-VN"), out value);
    }

    private static bool TryInteger(IXLCell cell, out int value)
    {
        value = 0;
        if (cell.DataType == XLDataType.Number)
        {
            var number = cell.GetValue<double>();
            if (number != Math.Truncate(number) || number > int.MaxValue || number < int.MinValue) return false;
            value = (int)number;
            return true;
        }
        return int.TryParse(cell.GetString().Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out value);
    }

    private static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        var normalized = text.Trim().Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            builder.Append(char.ToLowerInvariant(ch));
        }
        return builder.ToString().Replace('đ', 'd').Replace("  ", " ").Trim();
    }

    private static void WriteTitle(IXLWorksheet ws, int columns, string title, string subtitle)
    {
        ws.Cell(1, 1).Value = title;
        ws.Range(1, 1, 1, columns).Merge();
        ws.Range(1, 1, 1, columns).Style.Fill.BackgroundColor = BrandTeal;
        ws.Range(1, 1, 1, columns).Style.Font.FontColor = White;
        ws.Range(1, 1, 1, columns).Style.Font.Bold = true;
        ws.Range(1, 1, 1, columns).Style.Font.FontSize = 16;
        ws.Range(1, 1, 1, columns).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Range(1, 1, 1, columns).Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        ws.Row(1).Height = 30;

        ws.Cell(2, 1).Value = "Dental Care";
        ws.Range(2, 1, 2, columns).Merge();
        ws.Range(2, 1, 2, columns).Style.Fill.BackgroundColor = BrandTealLight;
        ws.Range(2, 1, 2, columns).Style.Font.FontColor = BrandTeal;
        ws.Range(2, 1, 2, columns).Style.Font.Bold = true;
        ws.Range(2, 1, 2, columns).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        ws.Row(2).Height = 22;

        ws.Cell(3, 1).Value = subtitle;
        ws.Range(3, 1, 3, columns).Merge();
        ws.Range(3, 1, 3, columns).Style.Font.FontColor = MutedText;
        ws.Range(3, 1, 3, columns).Style.Font.Italic = true;
        ws.Row(3).Height = 20;
    }

    private static void WriteHeader(IXLWorksheet ws, string[] headers)
    {
        for (var c = 0; c < headers.Length; c++)
            ws.Cell(HeaderRow, c + 1).Value = headers[c];
        var range = ws.Range(HeaderRow, 1, HeaderRow, headers.Length);
        range.Style.Fill.BackgroundColor = BrandTeal;
        range.Style.Font.FontColor = White;
        range.Style.Font.Bold = true;
        range.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        range.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        range.Style.Alignment.WrapText = true;
        range.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        ws.Row(HeaderRow).Height = 30;
    }

    private static void StyleDataRow(IXLWorksheet ws, int row, int columns, bool zebra)
    {
        var range = ws.Range(row, 1, row, columns);
        range.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.OutsideBorderColor = BorderGrey;
        range.Style.Border.InsideBorderColor = BorderGrey;
        range.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        if (zebra) range.Style.Fill.BackgroundColor = ZebraFill;
    }

    private static void BuildGuide(IXLWorksheet ws)
    {
        ws.Cell(1, 1).Value = "HƯỚNG DẪN NHẬP DANH SÁCH DỊCH VỤ";
        ws.Range(1, 1, 1, 2).Merge();
        ws.Range(1, 1, 1, 2).Style.Font.Bold = true;
        ws.Range(1, 1, 1, 2).Style.Font.FontSize = 14;
        var lines = new[]
        {
            ("Cột", "Ý nghĩa"),
            ("Mã dịch vụ", "Bắt buộc, tối đa 50 ký tự. Là khóa cập nhật: mã đã có sẽ cập nhật, mã mới sẽ tạo mới."),
            ("Tên dịch vụ", "Bắt buộc, tối đa 255 ký tự."),
            ("Nhóm dịch vụ", "Tùy chọn, tối đa 150 ký tự. Nhóm chưa tồn tại sẽ được tạo tự động."),
            ("Đơn vị", "Tùy chọn, tối đa 50 ký tự (VD: răng, lần, hàm)."),
            ("Đơn giá", "Bắt buộc, số không âm."),
            ("Thời gian (phút)", "Tùy chọn, số nguyên lớn hơn 0; để trống nếu không rõ."),
            ("Mô tả", "Tùy chọn, tối đa 1.000 ký tự."),
            ("Trạng thái", "Đang áp dụng hoặc Tạm ngưng; để trống mặc định Đang áp dụng."),
            ("Quy tắc", "Mã trùng trong tệp bị báo lỗi. Nếu còn bất kỳ lỗi nào, hệ thống không ghi dòng nào."),
            ("Giới hạn", "Tệp .xlsx tối đa 5 MB, tối đa 1.000 dòng dữ liệu."),
            ("Lưu ý", "Dịch vụ không có trong tệp sẽ không bị xóa khỏi hệ thống.")
        };
        for (var i = 0; i < lines.Length; i++)
        {
            ws.Cell(i + 3, 1).Value = lines[i].Item1;
            ws.Cell(i + 3, 2).Value = lines[i].Item2;
            ws.Cell(i + 3, 1).Style.Font.Bold = true;
            ws.Cell(i + 3, 2).Style.Alignment.WrapText = true;
        }
        ws.Column(1).Width = 22;
        ws.Column(2).Width = 96;
    }

    private static byte[] Save(XLWorkbook workbook)
    {
        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }
}
