# Nghiệp vụ phòng khám nha khoa và dữ liệu mẫu

Danh mục đi kèm có **8 nhóm và 26 dịch vụ**. Đơn giá lấy từ bảng công khai của Nha Khoa Kim, Chi nhánh 49, tra cứu ngày 29/11/2026. Tên và mã `REF-KIM-*` được chuẩn hóa để dùng trong dự án. Giá trị `0` biểu thị khám tổng quát miễn phí theo nguồn. Giá được lưu bằng số nguyên VND theo từng đơn vị tính. Các dòng chỉ có giá “từ” hoặc cần báo giá riêng nên được duyệt trước khi thêm vào danh mục có đơn giá cố định. [Bảng giá công khai tại chi nhánh 49](https://nhakhoakim.com/chi-nhanh/500-502-nguyen-thi-minh-khai-phuong-2-quan-3)

| Mã dịch vụ | Tên dùng trong ứng dụng | Đơn vị | Đơn giá (VND) |
| --- | --- | --- | ---: |
| `REF-KIM-KHAM-TONG-QUAT` | Khám nha khoa tổng quát | Lần | 0 |
| `REF-KIM-CAO-VOI` | Cạo vôi kèm đánh bóng | 2 hàm | 500.000 |
| `REF-KIM-TRAM-THAM-MY-1` | Hàn trám thẩm mỹ mức 1 | Răng | 700.000 |
| `REF-KIM-TUY-HAM-LON` | Điều trị tủy răng hàm lớn | Răng | 4.000.000 |
| `REF-KIM-IMPLANT-DIO` | Trụ implant Dio | Trụ | 21.000.000 |
| `REF-KIM-MAC-CAI-KIM-LOAI-DON-GIAN` | Chỉnh nha mắc cài kim loại mức đơn giản | Liệu trình | 40.000.000 |

Giá trong tệp là giá ở cột dịch vụ của nhà cung cấp nguồn. Phòng khám cần phê duyệt đơn giá áp dụng, thuế và các khoản đi kèm trước khi dùng cho hóa đơn thực tế. Một đơn giá tính trên **trụ implant** chỉ đại diện dòng trụ, vì báo giá hoàn chỉnh có thể cần thêm khớp nối, mão và các hạng mục khác. [Cách đọc đơn giá implant theo trụ](https://nhakhoaparis.vn/bang-gia-dich-vu-nha-khoa)

## Luồng nghiệp vụ và dữ liệu trong dự án

| Bước | Nhân sự và thao tác | Collection đang dùng | Quy tắc dữ liệu |
| --- | --- | --- | --- |
| 1. Khai báo vận hành | Quản trị thiết lập chi nhánh, bác sĩ, ca làm việc, quyền và danh mục dịch vụ. | `clinics`, `doctors`, `users`, `roles`, `serviceCategories`, `services` | Nhóm và dịch vụ trong bản hiện tại là danh mục chung. Mỗi mã dịch vụ có một đơn giá và một đơn vị tính. |
| 2. Đặt lịch và tiếp đón | Lễ tân tìm hồ sơ hiện có, tạo lịch theo chi nhánh và bác sĩ, xác nhận rồi check-in khi bệnh nhân đến. | `patients`, `appointments`, `doctors` | Lịch và bệnh nhân thuộc đúng chi nhánh. Dịch vụ đặt trước dùng để chuẩn bị buổi khám. Đơn giá và số lượng tính tiền được xác định ở bước lập hóa đơn. |
| 3. Khám và theo dõi điều trị | Bác sĩ ghi nhận tiền sử, cập nhật sơ đồ răng, đính kèm ảnh khi có và quản lý hạng mục điều trị qua nhiều buổi. | `patients`, `medicalImages`, `treatmentPlans`, `treatmentSteps` | Gắn đúng bệnh nhân và răng liên quan. Một lịch hẹn đại diện một buổi. Phác đồ có thể kéo dài qua nhiều lịch hẹn. |
| 4. Đơn thuốc và vật tư | Bác sĩ phát hành đơn khi có chỉ định. Nhân viên có quyền cấp phát hoặc lập phiếu xuất vật tư phục vụ ca điều trị. | `prescriptions`, `inventoryItems`, `inventoryBatches`, `stockDocuments`, `inventoryTransactions` | Quản lý lô và hạn dùng. Khi xuất theo FEFO, ưu tiên lô hợp lệ có hạn dùng gần nhất và ghi chứng từ phát sinh. |
| 5. Lập hóa đơn và thu tiền | Thu ngân lập hóa đơn từ dịch vụ đã thống nhất, sau đó ghi nhận từng khoản thanh toán. | `invoices`, `bankTransferReceipts`, `cashierShifts` | Dòng hóa đơn giữ mô tả, số lượng, đơn giá tại thời điểm lập và có thể giữ mã răng. Đổi bảng giá về sau cần giữ nguyên lịch sử hóa đơn. |
| 6. Đối soát và tái khám | Thu ngân đối chiếu giao dịch, chốt ca. Lễ tân hoặc bệnh nhân đặt lịch tái khám. Hồ sơ bảo hiểm xử lý theo từng yêu cầu. | `cashierShifts`, `bankTransferReceipts`, `appointments`, `insuranceClaims`, `patientPortalAccess` | Phiên thu tiền, yêu cầu bảo hiểm và lịch tái khám có trạng thái riêng. Quan hệ với bệnh nhân và chi nhánh được lưu theo nghiệp vụ. |

Vòng đời lịch khám thông thường trong mã nguồn đi từ `Pending` → `Confirmed` → `CheckedIn` → `InProgress` → `Completed`. Dữ liệu lịch cần bao phủ cả ca hủy và ca vắng. Đối với hóa đơn thu nhiều lần, kiểm tra `Unpaid` → `PartiallyPaid` → `Paid`.

### Phân loại để nhập dữ liệu

- **Danh mục dùng chung** gồm nhóm dịch vụ, mã dịch vụ, đơn vị, đơn giá tham khảo và nguồn. Bộ dữ liệu đi kèm chứa phần này.
- **Cấu hình theo phòng khám** gồm giờ hoạt động, bác sĩ, ca trực, chính sách giá, nhà cung cấp, quy cách vật tư và tồn đầu kỳ. Khi đưa vào vận hành, lấy từ dữ liệu đã duyệt của chính phòng khám.
- **Dữ liệu phát sinh** gồm bệnh nhân, lịch hẹn, bệnh án, ảnh, hóa đơn, thanh toán và xuất kho. Dùng hồ sơ giả lập trong môi trường phát triển. Hồ sơ vận hành được tạo qua luồng nghiệp vụ hoặc import từ hệ thống của phòng khám bằng ánh xạ đã kiểm tra.

Nếu dự án cần một dịch vụ có giá khác theo chi nhánh hoặc theo ngày hiệu lực, bổ sung bảng giá theo chi nhánh và thời gian áp dụng. Kiểu dữ liệu hiện tại giữ `unitPrice` trên `services`, nên bộ mẫu dùng một mức giá cho mỗi mã với cùng một nguồn để giá có thể đối chiếu được.

## Nhập danh mục vào MongoDB qua API

[Dữ liệu JSON](seed/dental-service-catalog.json) dùng tên trường dành cho bước nhập. [Script PowerShell](seed/Import-ServiceCatalog.ps1) gọi API .NET để tạo nhóm, nhận ID nhóm rồi tạo dịch vụ. API ghi hai collection `serviceCategories` và `services` bằng mapper hiện có, giữ đúng UUID và kiểu tiền Decimal128.

Từ thư mục gốc dự án, xem trước giá và kiểm tra tệp:

```powershell
.\docs\seed\Import-ServiceCatalog.ps1
```

Chạy API profile `http`, sau đó nhập vào cơ sở dữ liệu mà API local đang kết nối. Tài khoản dùng để nhập cần quyền `settings.manage`, ví dụ SuperAdmin. PowerShell sẽ hỏi tài khoản và mật khẩu tại máy.

```powershell
.\docs\seed\Import-ServiceCatalog.ps1 -Apply
```

- `-Apply` tạo dịch vụ ở trạng thái ngừng hoạt động để bạn rà soát tại trang **Dịch vụ & Bảng giá**. Thêm `-Activate` trong lần nhập đầu nếu cần dùng ngay cho demo local.
- Script nối theo tên nhóm và bỏ qua dịch vụ đã có cùng mã. Nếu lần nhập bị gián đoạn, chạy lại để tạo các mục còn thiếu. Có thể truyền `-ApiBaseUrl` nếu API chạy ở cổng khác.
- Nếu máy chặn script cục bộ do chế độ mặc định của PowerShell, chạy lệnh dưới đây để dùng `RemoteSigned` riêng cho tiến trình nhập.

```powershell
& (Join-Path $PSHOME 'powershell.exe') -NoProfile -ExecutionPolicy RemoteSigned -File .\docs\seed\Import-ServiceCatalog.ps1 -Apply
```

## Ca kiểm thử nghiệp vụ

Các tình huống dưới đây dùng dữ liệu giả lập. Tạo hồ sơ có tên như **Bệnh nhân Demo 01**, chọn bác sĩ và giờ làm việc đang có ở chi nhánh thử nghiệm. Dùng mã bệnh nhân do app cấp. Số liệu thanh toán dùng để kiểm tra sổ thu, và số liệu vật tư dùng để kiểm tra tồn.

| Ca | Dữ liệu đầu vào | Kết quả cần thấy |
| --- | --- | --- |
| Một buổi, trả đủ | Demo 01, lịch cạo vôi. Một dòng `REF-KIM-CAO-VOI` số lượng 1, thu tiền mặt 500.000 đ. | Lịch hoàn thành. Hóa đơn `Paid` và còn phải thu 0 đ. |
| Tính tiền theo số răng | Demo 02, hai dòng hàn trám cùng mã `REF-KIM-TRAM-THAM-MY-1` cho hai răng khác nhau, số lượng 1 trên mỗi dòng. | Hóa đơn lưu đúng răng và tổng tiền 1.400.000 đ trước chiết khấu. |
| Điều trị nhiều buổi, thu nhiều lần | Demo 03, lập một phác đồ minh họa có hai hạng mục. Dòng `REF-KIM-TUY-HAM-LON` giá 4.000.000 đ. Ghi nhận 1.000.000 đ rồi 3.000.000 đ. | Lần đầu `PartiallyPaid`, còn 3.000.000 đ. Lần sau `Paid`, còn 0 đ. Lịch tái khám là một lịch riêng. |
| Khám không thu phí | Demo 04, lịch khám tổng quát và giá 0 đ theo dữ liệu tham khảo. | Kiểm tra luồng hoàn thành lịch và hiển thị dịch vụ miễn phí. Ca khám không phát sinh giao dịch thu tiền trong kịch bản này. |
| Vắng hẹn | Demo 05, tạo và xác nhận một lịch rồi đánh dấu vắng. | Lịch hiển thị vắng hẹn. Không tạo hóa đơn trong kịch bản này. |
| Kho theo hạn dùng | Cùng một vật tư mẫu, lô A còn 3 đơn vị hạn ngày T+30, lô B còn 10 đơn vị hạn T+90. Xuất 5 đơn vị qua phiếu xuất. | Lô A giảm 3, lô B giảm 2 và còn 8. Chứng từ lưu được hai lô đã xuất. |

Thứ tự chạy thử nên là **danh mục → chi nhánh và bác sĩ → hồ sơ giả lập → lịch hẹn → khám/phác đồ → hóa đơn và thu tiền → kiểm tra báo cáo hoặc đối soát**. Tạo dữ liệu qua màn hình hoặc API để hệ thống thiết lập quan hệ, trạng thái và số chứng từ.
