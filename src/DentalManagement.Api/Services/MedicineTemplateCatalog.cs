namespace DentalManagement.Api.Services;

public sealed record MedicineTemplateItem(
    string Code,
    string Name,
    string Category,
    string Unit,
    string Route,
    string? Instructions,
    string? Description);

public static class MedicineTemplateCatalog
{
    public static IReadOnlyList<string> Categories { get; } =
    [
        "Kháng sinh",
        "Giảm đau",
        "Kháng viêm",
        "Sát khuẩn",
        "Gây tê",
        "Vitamin và khoáng chất",
        "Khác"
    ];

    public static IReadOnlyList<string> Units { get; } =
    [
        "Viên",
        "Gói",
        "Chai",
        "Lọ",
        "Ống",
        "Tuýp",
        "Hộp",
        "Vỉ",
        "ml",
        "g"
    ];

    public static IReadOnlyList<string> Routes { get; } =
    [
        "Uống",
        "Bôi",
        "Súc miệng",
        "Ngậm",
        "Xịt",
        "Tiêm",
        "Dùng ngoài"
    ];

    public static IReadOnlyList<MedicineTemplateItem> Items { get; } =
    [
        // Kháng sinh
        new("TH-001", "Amoxicillin 500mg", "Kháng sinh", "Viên", "Uống", "Uống đủ liệu trình theo chỉ định của bác sĩ.", "Kháng sinh nhóm beta-lactam dùng điều trị nhiễm khuẩn răng miệng."),
        new("TH-002", "Amoxicillin/Clavulanate 500mg/125mg", "Kháng sinh", "Viên", "Uống", "Uống trong bữa ăn theo chỉ định của bác sĩ.", "Kháng sinh phổ rộng kết hợp chất ức chế beta-lactamase."),
        new("TH-003", "Metronidazole 250mg", "Kháng sinh", "Viên", "Uống", "Uống sau ăn; tránh rượu trong thời gian dùng thuốc.", "Kháng sinh nhóm nitroimidazole dùng cho nhiễm khuẩn kỵ khí."),
        new("TH-004", "Clindamycin 300mg", "Kháng sinh", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Kháng sinh dùng điều trị nhiễm khuẩn răng miệng."),
        new("TH-005", "Azithromycin 500mg", "Kháng sinh", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Kháng sinh macrolide dùng trong nhiễm khuẩn răng miệng."),
        new("TH-006", "Spiramycin 1.500.000 UI", "Kháng sinh", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Kháng sinh macrolide thường dùng trong nha khoa."),

        // Giảm đau
        new("TH-007", "Paracetamol 500mg", "Giảm đau", "Viên", "Uống", "Uống khi đau, không vượt quá liều khuyến cáo.", "Thuốc giảm đau, hạ sốt."),
        new("TH-008", "Paracetamol 250mg gói", "Giảm đau", "Gói", "Uống", "Pha uống theo chỉ định của bác sĩ.", "Thuốc giảm đau, hạ sốt dạng gói."),

        // Kháng viêm
        new("TH-009", "Ibuprofen 400mg", "Kháng viêm", "Viên", "Uống", "Uống sau ăn theo chỉ định của bác sĩ.", "Kháng viêm không steroid, giảm đau."),
        new("TH-010", "Alpha Choay 250 UI", "Kháng viêm", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Hỗ trợ chống phù nề, kháng viêm."),
        new("TH-011", "Medrol 16mg (Methylprednisolone)", "Kháng viêm", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Corticoid kháng viêm, chống dị ứng."),
        new("TH-012", "Celecoxib 200mg", "Kháng viêm", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Kháng viêm chọn lọc COX-2."),
        new("TH-013", "Diclofenac 50mg", "Kháng viêm", "Viên", "Uống", "Uống sau ăn theo chỉ định của bác sĩ.", "Kháng viêm, giảm đau."),

        // Sát khuẩn
        new("TH-014", "Chlorhexidine 0,12% 250ml", "Sát khuẩn", "Chai", "Súc miệng", "Súc miệng theo hướng dẫn, không nuốt.", "Dung dịch sát khuẩn khoang miệng."),
        new("TH-015", "Chlorhexidine 0,12% 15ml", "Sát khuẩn", "Ống", "Súc miệng", "Dùng một lần, súc miệng rồi nhổ.", "Ống sát khuẩn khoang miệng dùng một lần."),
        new("TH-016", "Povidone-Iodine 1% 10ml", "Sát khuẩn", "Chai", "Bôi", "Bôi vào vùng tổn thương theo chỉ định.", "Dung dịch sát khuẩn da và niêm mạc."),
        new("TH-017", "Hydrogen Peroxide 3% 100ml", "Sát khuẩn", "Chai", "Súc miệng", "Pha loãng để súc miệng theo hướng dẫn.", "Dung dịch sát khuẩn, làm sạch khoang miệng."),
        new("TH-018", "Nystatin 100.000 UI/ml 30ml", "Sát khuẩn", "Chai", "Súc miệng", "Dùng theo chỉ định, giữ trong miệng trước khi nuốt.", "Kháng nấm dùng điều trị nấm miệng."),
        new("TH-019", "Benzydamine 0,15% 150ml", "Sát khuẩn", "Chai", "Súc miệng", "Súc miệng theo chỉ định của bác sĩ.", "Giảm đau, kháng viêm khoang miệng."),

        // Gây tê
        new("TH-020", "Gel Lidocaine 2% 10g", "Gây tê", "Tuýp", "Bôi", "Bôi tại chỗ trước thủ thuật.", "Gel gây tê niêm mạc miệng."),
        new("TH-021", "Lidocaine 2% 1,8ml", "Gây tê", "Ống", "Tiêm", "Tiêm theo chỉ định của bác sĩ.", "Thuốc gây tê tại chỗ trong nha khoa."),
        new("TH-022", "Articaine 4% 1,8ml", "Gây tê", "Ống", "Tiêm", "Tiêm theo chỉ định của bác sĩ.", "Thuốc gây tê tại chỗ có phối hợp co mạch."),
        new("TH-023", "Mepivacaine 3% 1,8ml", "Gây tê", "Ống", "Tiêm", "Tiêm theo chỉ định của bác sĩ.", "Thuốc gây tê tại chỗ trong nha khoa."),
        new("TH-024", "Benzocaine 20% gel", "Gây tê", "Tuýp", "Bôi", "Bôi tại chỗ trước thủ thuật.", "Gel gây tê niêm mạc."),

        // Vitamin và khoáng chất
        new("TH-025", "Vitamin C 500mg", "Vitamin và khoáng chất", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Hỗ trợ tăng đề kháng và lành thương."),
        new("TH-026", "Calcium + Vitamin D3", "Vitamin và khoáng chất", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Hỗ trợ sức khỏe xương và răng."),
        new("TH-027", "Vitamin B complex", "Vitamin và khoáng chất", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Hỗ trợ phục hồi sau điều trị."),

        // Khác
        new("TH-028", "Gel Fluor 1,23% 10g", "Khác", "Tuýp", "Bôi", "Bôi theo chỉ định của nha sĩ.", "Gel phòng ngừa sâu răng và làm bền men răng."),
        new("TH-029", "Xylitol 5% 250ml", "Khác", "Chai", "Súc miệng", "Súc miệng sau khi đánh răng.", "Nước súc miệng hỗ trợ phòng sâu răng."),
        new("TH-030", "Triamcinolone 0,1% 5g", "Khác", "Tuýp", "Bôi", "Bôi mỏng lên vùng niêm mạc theo chỉ định.", "Thuốc bôi điều trị viêm loét miệng."),
        new("TH-031", "Tranexamic acid 500mg", "Khác", "Viên", "Uống", "Uống theo chỉ định của bác sĩ.", "Hỗ trợ cầm máu trong một số tình trạng chảy máu."),
        new("TH-032", "Zinc Oxide Eugenol 10g", "Khác", "Hộp", "Bôi", "Dùng theo chỉ định của bác sĩ.", "Chế phẩm bôi trong một số thủ thuật nha khoa.")
    ];
}
