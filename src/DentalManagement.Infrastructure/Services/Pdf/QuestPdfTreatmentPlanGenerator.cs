using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Treatments;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace DentalManagement.Infrastructure.Services.Pdf;

public sealed class QuestPdfTreatmentPlanGenerator : ITreatmentPlanPdfGenerator
{
    private const string PrimaryColor = "#0F766E";      // Teal 700 - Màu thương hiệu nha khoa
    private const string PrimaryLight = "#F0FDFA";      // Teal 50
    private const string BorderColor = "#CBD5E1";       // Slate 300
    private const string TextDark = "#0F172A";          // Slate 900
    private const string TextMuted = "#475569";         // Slate 600

    static QuestPdfTreatmentPlanGenerator()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public byte[] Generate(TreatmentPlanPdfModel model)
    {
        var clinicName = string.IsNullOrWhiteSpace(model.Clinic?.Name)
            ? "PHÒNG KHÁM NHA KHOA"
            : model.Clinic!.Name.ToUpperInvariant();
        var clinicAddress = model.Clinic?.Address ?? "Địa chỉ phòng khám đang cập nhật";
        var clinicPhone = model.Clinic?.Phone ?? "---";
        var clinicEmail = model.Clinic?.Email ?? "---";

        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(1.5f, Unit.Centimetre);
                page.PageColor(Colors.White);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor(TextDark).FontFamily("Arial"));

                page.Header().Element(header => ComposeHeader(header, clinicName, clinicAddress, clinicPhone, clinicEmail, model.Plan));
                page.Content().Element(content => ComposeContent(content, model));
                page.Footer().Element(ComposeFooter);
            });
        });

        return document.GeneratePdf();
    }

    private static void ComposeHeader(
        IContainer container,
        string clinicName,
        string address,
        string phone,
        string email,
        TreatmentPlan plan)
    {
        container.Column(col =>
        {
            col.Item().Row(row =>
            {
                row.RelativeItem().Column(left =>
                {
                    left.Item().Text(clinicName).FontSize(15).Bold().FontColor(PrimaryColor);
                    left.Item().PaddingTop(2).Text($"Địa chỉ: {address}").FontSize(8.5f).FontColor(TextMuted);
                    left.Item().Text($"Hotline: {phone}  |  Email: {email}").FontSize(8.5f).FontColor(TextMuted);
                });

                row.ConstantItem(150).AlignRight().Column(right =>
                {
                    right.Item().AlignRight().Text("MÃ PHÁC ĐỒ").FontSize(8).FontColor(TextMuted);
                    right.Item().AlignRight().Text($"#{plan.Id.ToString("N")[..8].ToUpperInvariant()}").FontSize(10).Bold().FontColor(PrimaryColor);
                    right.Item().AlignRight().Text($"Ngày lập: {plan.CreatedAt.ToLocalTime():dd/MM/yyyy}").FontSize(8.5f).FontColor(TextMuted);
                });
            });

            col.Item().PaddingTop(8).LineHorizontal(1.5f).LineColor(PrimaryColor);

            col.Item().PaddingTop(10).AlignCenter().Text("KẾ HOẠCH ĐIỀU TRỊ & PHIẾU CAM KẾT")
                .FontSize(14).Bold().FontColor(PrimaryColor);
            col.Item().AlignCenter().Text($"Phác đồ: {plan.Name}")
                .FontSize(10.5f).SemiBold().FontColor(TextDark);
        });
    }

    private static void ComposeContent(IContainer container, TreatmentPlanPdfModel model)
    {
        var patient = model.Patient;
        var plan = model.Plan;

        container.PaddingTop(12).Column(col =>
        {
            // 1. Thông tin hành chính
            col.Item().Background(PrimaryLight).Border(0.5f).BorderColor(BorderColor).Padding(10).Column(info =>
            {
                info.Item().Row(r =>
                {
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Bệnh nhân: ").SemiBold();
                        t.Span(patient.FullName);
                    });
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Mã hồ sơ: ").SemiBold();
                        t.Span(patient.PatientCode);
                    });
                });
                info.Item().PaddingTop(4).Row(r =>
                {
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Số điện thoại: ").SemiBold();
                        t.Span(patient.PhoneNumber ?? "---");
                    });
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Bác sĩ phụ trách: ").SemiBold();
                        t.Span(model.DoctorName ?? "Chưa phân công");
                    });
                });
                info.Item().PaddingTop(4).Row(r =>
                {
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Ngày bắt đầu: ").SemiBold();
                        t.Span(plan.StartDate.ToLocalTime().ToString("dd/MM/yyyy"));
                    });
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Dự kiến kết thúc: ").SemiBold();
                        t.Span(plan.EndDate.HasValue ? plan.EndDate.Value.ToLocalTime().ToString("dd/MM/yyyy") : "---");
                    });
                });
            });

            // 2. Bảng lộ trình điều trị
            col.Item().PaddingTop(14).Text("I. LỘ TRÌNH ĐIỀU TRỊ CHI TIẾT").FontSize(11).Bold().FontColor(PrimaryColor);
            col.Item().PaddingTop(6).Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.ConstantColumn(30);
                    columns.RelativeColumn(3);
                    columns.RelativeColumn(1.5f);
                    columns.RelativeColumn(1.5f);
                    columns.RelativeColumn(1.5f);
                });

                table.Header(header =>
                {
                    static IContainer HeaderCell(IContainer c) => c
                        .Background(PrimaryColor)
                        .PaddingVertical(6)
                        .PaddingHorizontal(5)
                        .AlignMiddle();

                    header.Cell().Element(HeaderCell).AlignCenter().Text("STT").FontSize(9).Bold().FontColor(Colors.White);
                    header.Cell().Element(HeaderCell).Text("Hạng mục / Dịch vụ").FontSize(9).Bold().FontColor(Colors.White);
                    header.Cell().Element(HeaderCell).AlignCenter().Text("Răng / Vị trí").FontSize(9).Bold().FontColor(Colors.White);
                    header.Cell().Element(HeaderCell).AlignCenter().Text("Trạng thái").FontSize(9).Bold().FontColor(Colors.White);
                    header.Cell().Element(HeaderCell).AlignRight().Text("Chi phí (VNĐ)").FontSize(9).Bold().FontColor(Colors.White);
                });

                if (model.Steps.Count == 0)
                {
                    table.Cell().ColumnSpan(5).Border(0.5f).BorderColor(BorderColor).Padding(10).AlignCenter()
                        .Text("Chưa có hạng mục điều trị nào được thêm vào phác đồ.").FontColor(TextMuted).Italic();
                }
                else
                {
                    for (var i = 0; i < model.Steps.Count; i++)
                    {
                        var step = model.Steps[i];
                        var bg = i % 2 == 1 ? "#F8FAFC" : "#FFFFFF";

                        IContainer BodyCell(IContainer c) => c
                            .Background(bg)
                            .BorderBottom(0.5f)
                            .BorderColor(BorderColor)
                            .PaddingVertical(5)
                            .PaddingHorizontal(5)
                            .AlignMiddle();

                        table.Cell().Element(BodyCell).AlignCenter().Text((i + 1).ToString()).FontSize(9);
                        table.Cell().Element(BodyCell).Column(c =>
                        {
                            c.Item().Text(step.Title).FontSize(9).SemiBold();
                            if (!string.IsNullOrWhiteSpace(step.Notes))
                            {
                                c.Item().Text(step.Notes).FontSize(8).FontColor(TextMuted);
                            }
                        });
                        table.Cell().Element(BodyCell).AlignCenter().Text(string.IsNullOrWhiteSpace(step.ToothPosition) ? "---" : step.ToothPosition).FontSize(9);
                        table.Cell().Element(BodyCell).AlignCenter().Text(TranslateStepStatus(step.Status)).FontSize(8.5f);
                        table.Cell().Element(BodyCell).AlignRight().Text($"{step.EstimatedCost:N0}").FontSize(9);
                    }
                }
            });

            // 3. Tổng hợp tài chính
            col.Item().PaddingTop(10).AlignRight().Width(240).Border(0.5f).BorderColor(BorderColor).Padding(8).Column(fin =>
            {
                fin.Item().Row(r =>
                {
                    r.RelativeItem().Text("Tổng chi phí gốc:").FontSize(9).FontColor(TextMuted);
                    r.ConstantItem(100).AlignRight().Text($"{plan.TotalOriginalCost:N0} đ").FontSize(9);
                });
                if (plan.DiscountAmount > 0)
                {
                    fin.Item().PaddingTop(3).Row(r =>
                    {
                        var promoLabel = string.IsNullOrWhiteSpace(plan.PromotionCode)
                            ? "Giảm giá:"
                            : $"Giảm giá ({plan.PromotionCode}):";
                        r.RelativeItem().Text(promoLabel).FontSize(9).FontColor(TextMuted);
                        r.ConstantItem(100).AlignRight().Text($"-{plan.DiscountAmount:N0} đ").FontSize(9).FontColor("#DC2626");
                    });
                }
                fin.Item().PaddingTop(5).BorderTop(0.5f).BorderColor(BorderColor).PaddingTop(4).Row(r =>
                {
                    r.RelativeItem().Text("TỔNG THANH TOÁN:").FontSize(9.5f).Bold().FontColor(PrimaryColor);
                    r.ConstantItem(100).AlignRight().Text($"{plan.FinalAmount:N0} đ").FontSize(10).Bold().FontColor(PrimaryColor);
                });
            });

            // 4. Nội dung cam kết
            col.Item().PaddingTop(14).Text("II. NỘI DUNG CAM KẾT ĐIỀU TRỊ").FontSize(11).Bold().FontColor(PrimaryColor);
            col.Item().PaddingTop(4).Text(
                "Tôi (bệnh nhân / người đại diện hợp pháp) xác nhận đã được bác sĩ tư vấn đầy đủ về tình trạng răng miệng, " +
                "phác đồ điều trị, thời gian dự kiến, các rủi ro có thể phát sinh và tổng chi phí như trên. " +
                "Tôi đồng ý thực hiện kế hoạch điều trị này và cam kết tuân thủ lịch hẹn cũng như hướng dẫn chuyên môn của bác sĩ.")
                .FontSize(9).LineHeight(1.35f).FontColor(TextDark);

            if (!string.IsNullOrWhiteSpace(plan.ConsentNotes))
            {
                col.Item().PaddingTop(4).Text($"Ghi chú cam kết: {plan.ConsentNotes}").FontSize(8.5f).Italic().FontColor(TextMuted);
            }

            // 5. Khu vực chữ ký
            col.Item().PaddingTop(16).Row(row =>
            {
                row.RelativeItem().Element(c => ComposeSignatureBox(
                    c,
                    "CHỮ KÝ BỆNH NHÂN",
                    patient.FullName,
                    plan.PatientSignatureBase64,
                    plan.PatientSignedAt));

                row.ConstantItem(24);

                row.RelativeItem().Element(c => ComposeSignatureBox(
                    c,
                    "CHỮ KÝ BÁC SĨ ĐIỀU TRỊ",
                    model.DoctorName ?? "Bác sĩ phụ trách",
                    plan.DoctorSignatureBase64,
                    plan.DoctorSignedAt));
            });
        });
    }

    private static void ComposeSignatureBox(
        IContainer container,
        string title,
        string signerName,
        string? signatureBase64,
        DateTimeOffset? signedAt)
    {
        container.Border(0.5f).BorderColor(BorderColor).Padding(8).Column(col =>
        {
            col.Item().AlignCenter().Text(title).FontSize(9.5f).Bold().FontColor(PrimaryColor);
            col.Item().AlignCenter().Text("(Ký và ghi rõ họ tên)").FontSize(8).Italic().FontColor(TextMuted);

            col.Item().PaddingVertical(6).Height(65).AlignCenter().AlignMiddle().Element(imgContainer =>
            {
                var bytes = TryDecodeBase64Image(signatureBase64);
                if (bytes is not null)
                {
                    imgContainer.Image(bytes).FitArea();
                }
                else
                {
                    imgContainer.Text("Chưa ký").FontSize(8.5f).Italic().FontColor("#94A3B8");
                }
            });

            col.Item().AlignCenter().Text(signerName).FontSize(9.5f).SemiBold();
            if (signedAt.HasValue)
            {
                col.Item().AlignCenter().Text($"Ngày ký: {signedAt.Value.ToLocalTime():dd/MM/yyyy HH:mm}").FontSize(8).FontColor(TextMuted);
            }
        });
    }

    private static void ComposeFooter(IContainer container)
    {
        container.BorderTop(0.5f).BorderColor(BorderColor).PaddingTop(6).Row(row =>
        {
            row.RelativeItem().Text("Cảm ơn Quý khách đã tin tưởng sử dụng dịch vụ nha khoa của chúng tôi.")
                .FontSize(8).Italic().FontColor(TextMuted);
            row.ConstantItem(80).AlignRight().Text(x =>
            {
                x.Span("Trang ").FontSize(8).FontColor(TextMuted);
                x.CurrentPageNumber().FontSize(8).FontColor(TextMuted);
                x.Span("/").FontSize(8).FontColor(TextMuted);
                x.TotalPages().FontSize(8).FontColor(TextMuted);
            });
        });
    }

    private static byte[]? TryDecodeBase64Image(string? base64)
    {
        if (string.IsNullOrWhiteSpace(base64))
        {
            return null;
        }

        try
        {
            var commaIndex = base64.IndexOf(',');
            var raw = commaIndex >= 0 ? base64[(commaIndex + 1)..] : base64;
            return Convert.FromBase64String(raw);
        }
        catch
        {
            return null;
        }
    }

    private static string TranslateStepStatus(TreatmentStepStatus status) => status switch
    {
        TreatmentStepStatus.Pending => "Chờ thực hiện",
        TreatmentStepStatus.InProgress => "Đang thực hiện",
        TreatmentStepStatus.Completed => "Hoàn thành",
        TreatmentStepStatus.Skipped => "Bỏ qua",
        _ => status.ToString()
    };
}
