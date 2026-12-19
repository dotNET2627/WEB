namespace DentalManagement.Api.Services;

public sealed record InventoryTemplateItem(
    string Code,
    string Name,
    string Category,
    string Unit,
    int MinimumStock,
    string? Company,
    string? Description);

public static class InventoryTemplateCatalog
{
    public static IReadOnlyList<string> Categories { get; } =
    [
        "Vật liệu trám răng",
        "Vật liệu lấy dấu",
        "Nội nha",
        "Phẫu thuật & Tiểu phẫu",
        "Thuốc & Gây tê",
        "Tiệt trùng & Bảo hộ",
        "Dụng cụ tiêu hao",
        "Chỉ khâu & Vật tư phẫu thuật",
        "Khác"
    ];

    public static IReadOnlyList<string> Units { get; } =
    [
        "Hộp",
        "Chai",
        "Lọ",
        "Tuýp",
        "Bộ",
        "Cái",
        "Chiếc",
        "Gói",
        "Ống",
        "Viên",
        "mL"
    ];

    public static IReadOnlyList<InventoryTemplateItem> Items { get; } =
    [
        // Vật liệu trám răng
        new("VT-TR-001", "Composite quang trùng A2 4g", "Vật liệu trám răng", "Ống", 10, "3M", "Composite trám thẩm mỹ màu A2, đóng ống 4g."),
        new("VT-TR-002", "Composite quang trùng A3 4g", "Vật liệu trám răng", "Ống", 10, "3M", "Composite trám thẩm mỹ màu A3, đóng ống 4g."),
        new("VT-TR-003", "Gel Etch 37% 5ml", "Vật liệu trám răng", "Tuýp", 10, "Ivoclar", "Gel ăn mòn men răng và ngà, tuýp 5ml."),
        new("VT-TR-004", "Keo Bonding One-Step 5ml", "Vật liệu trám răng", "Chai", 8, "3M", "Keo dán nha khoa quang trùng, chai 5ml."),
        new("VT-TR-005", "Xi măng GIC Fuji IX", "Vật liệu trám răng", "Hộp", 8, "GC", "Xi măng thủy tinh ionomer trám răng, hộp bột và lỏng."),
        new("VT-TR-006", "Xi măng trám tạm Cavit 15g", "Vật liệu trám răng", "Tuýp", 6, "3M", "Vật liệu trám tạm, tuýp 15g."),
        new("VT-TR-007", "Đệm lót Dycal 13g", "Vật liệu trám răng", "Hộp", 6, "Dentsply Sirona", "Vật liệu đệm lót tủy, hộp bột và lỏng."),

        // Vật liệu lấy dấu
        new("VT-LD-001", "Alginate lấy dấu 453g", "Vật liệu lấy dấu", "Gói", 10, "Zhermack", "Bột lấy dấu alginate, gói 453g."),
        new("VT-LD-002", "Silicon cộng thêm A 50ml", "Vật liệu lấy dấu", "Tuýp", 12, "3M", "Silicon lấy dấu cộng thêm, phần A tuýp 50ml."),
        new("VT-LD-003", "Silicon cộng thêm B 50ml", "Vật liệu lấy dấu", "Tuýp", 12, "3M", "Silicon lấy dấu cộng thêm, phần B tuýp 50ml."),
        new("VT-LD-004", "Silicon lấy dấu trừ 300ml", "Vật liệu lấy dấu", "Hộp", 6, "Zhermack", "Silicon lấy dấu trừ, hộp 300ml."),
        new("VT-LD-005", "Thìa lấy dấu hàm trên size M", "Vật liệu lấy dấu", "Cái", 20, "Vật tư Y tế Việt Nam", "Thìa nhựa lấy dấu hàm trên cỡ M."),
        new("VT-LD-006", "Thìa lấy dấu hàm dưới size M", "Vật liệu lấy dấu", "Cái", 20, "Vật tư Y tế Việt Nam", "Thìa nhựa lấy dấu hàm dưới cỡ M."),
        new("VT-LD-007", "Sáp cắn loại cứng", "Vật liệu lấy dấu", "Hộp", 10, "Kerr", "Sáp ghi dấu khớp cắn loại cứng."),

        // Nội nha
        new("VT-NN-001", "Trâm K-File size 15", "Nội nha", "Hộp", 10, "Dentsply Sirona", "Trâm tay nội nha K-File số 15, hộp 6 cái."),
        new("VT-NN-002", "Trâm K-File size 20", "Nội nha", "Hộp", 10, "Dentsply Sirona", "Trâm tay nội nha K-File số 20, hộp 6 cái."),
        new("VT-NN-003", "Trâm K-File size 25", "Nội nha", "Hộp", 10, "Dentsply Sirona", "Trâm tay nội nha K-File số 25, hộp 6 cái."),
        new("VT-NN-004", "Trâm xoay ProTaper Gold F1", "Nội nha", "Hộp", 8, "Dentsply Sirona", "Trâm xoay tạo hình ống tủy F1, hộp 6 cái."),
        new("VT-NN-005", "Trâm xoay ProTaper Gold F2", "Nội nha", "Hộp", 8, "Dentsply Sirona", "Trâm xoay tạo hình ống tủy F2, hộp 6 cái."),
        new("VT-NN-006", "Dung dịch NaOCl 3% 100ml", "Nội nha", "Chai", 10, "Vật tư Y tế Việt Nam", "Dung dịch súc rửa ống tủy Natri hypochlorit 3%."),
        new("VT-NN-007", "Gel EDTA 17% 5ml", "Nội nha", "Ống", 10, "Meta Biomed", "Gel làm sạch và bôi trơn ống tủy, ống 5ml."),
        new("VT-NN-008", "Xi măng trám bít AH Plus", "Nội nha", "Hộp", 6, "Dentsply Sirona", "Xi măng trám bít ống tủy, hộp bột và lỏng."),

        // Phẫu thuật & Tiểu phẫu
        new("VT-PT-001", "Kìm nhổ răng hàm trên 18L", "Phẫu thuật & Tiểu phẫu", "Cái", 5, "Vật tư Y tế Việt Nam", "Kìm nhổ răng hàm trên số 18L bằng inox."),
        new("VT-PT-002", "Kìm nhổ răng hàm dưới 17", "Phẫu thuật & Tiểu phẫu", "Cái", 5, "Vật tư Y tế Việt Nam", "Kìm nhổ răng hàm dưới số 17 bằng inox."),
        new("VT-PT-003", "Bộ cạy răng", "Phẫu thuật & Tiểu phẫu", "Bộ", 5, "Vật tư Y tế Việt Nam", "Bộ 3 cạy răng inox dùng tiểu phẫu."),
        new("VT-PT-004", "Tay khám nha khoa số 5", "Phẫu thuật & Tiểu phẫu", "Cái", 8, "Vật tư Y tế Việt Nam", "Cán khám inox đầu số 5."),
        new("VT-PT-005", "Bay bóc tách màng xương", "Phẫu thuật & Tiểu phẫu", "Cái", 6, "Vật tư Y tế Việt Nam", "Bay inox bóc tách màng xương."),
        new("VT-PT-006", "Curette Gracey 5-6", "Phẫu thuật & Tiểu phẫu", "Cái", 8, "Hu-Friedy", "Dụng cụ lấy cao răng Gracey 5-6."),
        new("VT-PT-007", "Kéo cắt chỉ thẳng", "Phẫu thuật & Tiểu phẫu", "Cái", 6, "Vật tư Y tế Việt Nam", "Kéo inox cắt chỉ thẳng 12 cm."),
        new("VT-PT-008", "Lưỡi dao mổ số 15C hộp 100", "Phẫu thuật & Tiểu phẫu", "Hộp", 5, "Vật tư Y tế Việt Nam", "Lưỡi dao mổ vô trùng số 15C, hộp 100 cái."),

        // Thuốc & Gây tê
        new("VT-TG-001", "Lidocaine 2% 1,8ml hộp 50", "Thuốc & Gây tê", "Hộp", 5, "Septodont", "Thuốc gây tê tại chỗ Lidocaine 2%, hộp 50 ống."),
        new("VT-TG-002", "Articaine 4% 1,8ml hộp 50", "Thuốc & Gây tê", "Hộp", 5, "Septodont", "Thuốc gây tê Articaine 4% có adrenaline, hộp 50 ống."),
        new("VT-TG-003", "Mepivacaine 3% 1,8ml hộp 50", "Thuốc & Gây tê", "Hộp", 5, "Septodont", "Thuốc gây tê Mepivacaine 3%, hộp 50 ống."),
        new("VT-TG-004", "Paracetamol 500mg", "Thuốc & Gây tê", "Viên", 20, "Dược phẩm TW", "Thuốc giảm đau hạ sốt Paracetamol 500mg."),
        new("VT-TG-005", "Ibuprofen 400mg", "Thuốc & Gây tê", "Viên", 20, "Dược phẩm TW", "Thuốc kháng viêm giảm đau Ibuprofen 400mg."),
        new("VT-TG-006", "Amoxicillin 500mg", "Thuốc & Gây tê", "Hộp", 6, "Dược phẩm TW", "Kháng sinh Amoxicillin 500mg, hộp 100 viên."),
        new("VT-TG-007", "Chlorhexidine 0,12% 250ml", "Thuốc & Gây tê", "Chai", 8, "Vật tư Y tế Việt Nam", "Nước súc miệng sát khuẩn Chlorhexidine 0,12%."),

        // Tiệt trùng & Bảo hộ
        new("VT-TT-001", "Găng tay nitrile size M hộp 100", "Tiệt trùng & Bảo hộ", "Hộp", 15, "Vật tư Y tế Việt Nam", "Găng tay nitrile không bột size M, hộp 100 chiếc."),
        new("VT-TT-002", "Găng tay nitrile size L hộp 100", "Tiệt trùng & Bảo hộ", "Hộp", 15, "Vật tư Y tế Việt Nam", "Găng tay nitrile không bột size L, hộp 100 chiếc."),
        new("VT-TT-003", "Khẩu trang y tế 4 lớp hộp 50", "Tiệt trùng & Bảo hộ", "Hộp", 10, "Vật tư Y tế Việt Nam", "Khẩu trang y tế 4 lớp, hộp 50 cái."),
        new("VT-TT-004", "Túi tiệt trùng tự dán 57x100mm", "Tiệt trùng & Bảo hộ", "Hộp", 10, "Vật tư Y tế Việt Nam", "Túi tiệt trùng tự dán 57x100mm, hộp 200 cái."),
        new("VT-TT-005", "Túi tiệt trùng tự dán 90x230mm", "Tiệt trùng & Bảo hộ", "Hộp", 10, "Vật tư Y tế Việt Nam", "Túi tiệt trùng tự dán 90x230mm, hộp 200 cái."),
        new("VT-TT-006", "Băng keo chỉ thị tiệt trùng", "Tiệt trùng & Bảo hộ", "Hộp", 8, "Vật tư Y tế Việt Nam", "Băng keo chỉ thị hóa học quy trình tiệt trùng."),
        new("VT-TT-007", "Dung dịch khử khuẩn bề mặt 1L", "Tiệt trùng & Bảo hộ", "Chai", 8, "Vật tư Y tế Việt Nam", "Dung dịch khử khuẩn bề mặt và dụng cụ, chai 1 lít."),
        new("VT-TT-008", "Cồn 70 độ 500ml", "Tiệt trùng & Bảo hộ", "Chai", 10, "Vật tư Y tế Việt Nam", "Cồn ethyl 70 độ sát khuẩn, chai 500ml."),

        // Dụng cụ tiêu hao
        new("VT-DC-001", "Bộ khay khám răng", "Dụng cụ tiêu hao", "Bộ", 15, "Vật tư Y tế Việt Nam", "Bộ khay khám gồm gương, thám trâm, cây xỉa."),
        new("VT-DC-002", "Ống hút nước bọt hộp 100", "Dụng cụ tiêu hao", "Hộp", 12, "Vật tư Y tế Việt Nam", "Ống hút nước bọt nhựa dùng một lần, hộp 100 cái."),
        new("VT-DC-003", "Gương miệng số 4 hộp 10", "Dụng cụ tiêu hao", "Hộp", 10, "Vật tư Y tế Việt Nam", "Gương miệng inox số 4, hộp 10 cái."),
        new("VT-DC-004", "Thám trâm cong đầu nhọn hộp 10", "Dụng cụ tiêu hao", "Hộp", 8, "Vật tư Y tế Việt Nam", "Thám trâm nha khoa cong đầu nhọn, hộp 10 cái."),
        new("VT-DC-005", "Cây xỉa bông gòn", "Dụng cụ tiêu hao", "Gói", 15, "Vật tư Y tế Việt Nam", "Cây xỉa bông gòn vô trùng, gói 100 cây."),
        new("VT-DC-006", "Bông gòn viên hộp 500 viên", "Dụng cụ tiêu hao", "Hộp", 10, "Vật tư Y tế Việt Nam", "Bông gòn viên thấm nước, hộp 500 viên."),
        new("VT-DC-007", "Đĩa mài kim cương tròn", "Dụng cụ tiêu hao", "Cái", 15, "Kerr", "Đĩa mài kim cương tròn dùng đánh bóng phục hình."),
        new("VT-DC-008", "Mũi khoan kim cương số 2", "Dụng cụ tiêu hao", "Cái", 20, "Mani", "Mũi khoan kim cương dạng tròn số 2."),

        // Chỉ khâu & Vật tư phẫu thuật
        new("VT-CK-001", "Chỉ khâu Vicryl 3-0 kim 3/8", "Chỉ khâu & Vật tư phẫu thuật", "Hộp", 6, "Ethicon", "Chỉ tiêu Vicryl 3-0 kim cong 3/8, hộp 12 sợi."),
        new("VT-CK-002", "Chỉ khâu Silk 4-0 kim tròn", "Chỉ khâu & Vật tư phẫu thuật", "Hộp", 6, "Ethicon", "Chỉ khâu Silk 4-0 kim tròn, hộp 12 sợi."),
        new("VT-CK-003", "Chỉ khâu Nylon 5-0 kim tam giác", "Chỉ khâu & Vật tư phẫu thuật", "Hộp", 6, "Ethicon", "Chỉ khâu Nylon 5-0 kim tam giác, hộp 12 sợi."),
        new("VT-CK-004", "Bột xương ghép Bio-Oss 0,5g", "Chỉ khâu & Vật tư phẫu thuật", "Lọ", 5, "Geistlich", "Bột xương ghép tái tạo xương, lọ 0,5g."),
        new("VT-CK-005", "Màng collagen tái tạo xương", "Chỉ khâu & Vật tư phẫu thuật", "Gói", 5, "Geistlich", "Màng collagen bảo vệ ổ nhổ và tái tạo xương."),
        new("VT-CK-006", "Bấc cầm máu Alveogyl", "Chỉ khâu & Vật tư phẫu thuật", "Hộp", 6, "Septodont", "Bấc cầm máu và sát khuẩn ổ nhổ răng, hộp 10 ống."),
        new("VT-CK-007", "Vật liệu cầm máu Surgicel", "Chỉ khâu & Vật tư phẫu thuật", "Hộp", 5, "Ethicon", "Vật liệu cầm máu hấp thụ sinh học, hộp 10 miếng."),

        // Khác
        new("VT-KH-001", "Thạch cao nha khoa loại III 1kg", "Khác", "Gói", 6, "Vật tư Y tế Việt Nam", "Bột thạch cao nha khoa loại III, gói 1kg."),
        new("VT-KH-002", "Khay in mô hình hàm", "Khác", "Cái", 18, "Vật tư Y tế Việt Nam", "Khay in mô hình hàm dùng cho kỹ thuật viên."),
        new("VT-KH-003", "Bộ răng nhựa hàm trên", "Khác", "Bộ", 5, "Vật tư Y tế Việt Nam", "Bộ răng nhựa thẩm mỹ hàm trên."),
        new("VT-KH-004", "Hộp đựng dụng cụ inox có nắp", "Khác", "Cái", 6, "Vật tư Y tế Việt Nam", "Hộp inox đựng dụng cụ nha khoa có nắp đậy."),
        new("VT-KH-005", "Dung dịch nước muối sinh lý 0,9% 500ml", "Khác", "Chai", 10, "Vật tư Y tế Việt Nam", "Dung dịch NaCl 0,9% dùng rửa và súc miệng.")
    ];
}
