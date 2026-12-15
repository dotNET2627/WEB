# Phase 3 – Doctor Revenue Statistics: Requirement Analysis

## 1. Mục tiêu & Phạm vi
Thống kê hiệu suất và doanh thu theo từng bác sĩ trong phòng khám (`ClinicId` cô lập), phục vụ quản lý điều trị và đối soát thu chi, không gộp nhầm với hoa hồng/lương bác sĩ (Doctor Compensation/Commission).

## 2. Phân tách khái niệm nghiệp vụ (Critical Business-Rule Analysis)

Trong codebase hiện tại (`TreatmentPlan`, `TreatmentStep`, `Invoice`, `InvoiceLine`, `Payment`, `ReceiptAllocation`), 4 khái niệm sau là **khác nhau hoàn toàn** và phải tách riêng thành các chỉ số độc lập:

| Khái niệm | Định nghĩa nghiệp vụ | Nguồn dữ liệu thực tế | Ghi chú quan trọng |
|---|---|---|---|
| **1. Completed Treatment Value** *(Giá trị điều trị hoàn thành)* | Tổng giá trị hạng mục điều trị do bác sĩ thực hiện đã hoàn thành trong kỳ | `TreatmentStep.Cost` (`Status == Completed`, `CompletedAt` trong kỳ), bác sĩ lấy từ `TreatmentStep.DoctorId ?? TreatmentPlan.DoctorId` | Không phải doanh thu kế toán vì chưa trừ giảm giá hóa đơn (`Invoice.DiscountValue`) và chưa chắc đã lập hóa đơn hoặc thu tiền. `TreatmentPlan.EstimatedCost` chỉ là dự toán ban đầu, không dùng để tính doanh thu. |
| **2. Invoiced Amount by Doctor** *(Doanh thu hóa đơn theo bác sĩ)* | Tổng giá trị ròng trên hóa đơn hợp lệ (`Status != Cancelled`, `IssuedAt` trong kỳ) phân bổ cho từng bác sĩ | `InvoiceLine` + `InvoiceAllocation.NetAmounts(...)` | Chỉ tính được chính xác cho các dòng có `TreatmentStepId` (liên kết `TreatmentStep.DoctorId ?? TreatmentPlan.DoctorId`) hoặc `DoctorId` trên dòng/phiếu thu. Các dòng tự do / legacy không có `TreatmentStepId` và không có `DoctorId` phải xếp vào nhóm **"Chưa phân bổ bác sĩ" (Unattributed)**, **không tự suy đoán**. |
| **3. Collected Amount by Doctor** *(Thực thu theo bác sĩ)* | Tiền thực thu (đã trừ hoàn tiền) trong kỳ (`Payment.PaidAt` trong kỳ) phân bổ cho từng bác sĩ | `Payment.Receipt.Allocations` (`DoctorId`, `Amount`) và `InvoiceAllocation.PaymentAllocations(invoice)` | Nguồn ưu tiên 1: `ReceiptAllocation.DoctorId` (do thu ngân chọn trực tiếp khi lập phiếu thu trong `PatientFinance`). Nguồn ưu tiên 2 (khi `Receipt == null`, ví dụ thanh toán VietQR/trực tiếp): phân bổ theo tỷ lệ dòng qua `InvoiceAllocation` nếu `InvoiceLine` gắn `TreatmentStepId`/`DoctorId`. Phần không xác định được bác sĩ đưa vào **Unattributed**, không bịa dữ liệu. |
| **4. Doctor Compensation / Commission** *(Hoa hồng / Chi trả bác sĩ)* | Tỷ lệ % hoặc mức thù lao trả cho bác sĩ | **Chưa có trong Domain** (`Doctor` chưa có trường tỷ lệ hoa hồng/bảng lương) | **Ngoài phạm vi Phase 3** nếu chưa có quy tắc tính hoa hồng được phê duyệt. Không tự định nghĩa công thức hoa hồng. |

## 3. Quy tắc chống tính trùng (Anti-Double-Counting)
- Một `TreatmentStep` chỉ thuộc tối đa 1 bác sĩ chính (`TreatmentStep.DoctorId ?? TreatmentPlan.DoctorId`).
- Một `InvoiceLine` có `NetAmount` duy nhất (tính bằng `InvoiceAllocation.NetAmounts` sau giảm giá hóa đơn). Tổng `InvoicedAmount` của tất cả bác sĩ + `Unattributed` **phải bằng đúng** `InvoicedRevenue` của Phase 2 (`Invoice.TotalAmount` của hóa đơn `Status != Cancelled`).
- Một `Payment` có `Amount` duy nhất; tổng `CollectedAmount` của tất cả bác sĩ + `Unattributed` **phải bằng đúng** `CollectedRevenue` của Phase 2 (`sum(Payment.Amount)` trong kỳ).
- **Refund** (`Payment.Amount < 0`, `RefundedPaymentId != null`): trừ trực tiếp vào bác sĩ đã nhận phần thanh toán gốc (qua `RefundedPaymentId` -> phân bổ của `Payment` gốc) tại ngày `PaidAt` của giao dịch hoàn tiền.
- Hóa đơn `Cancelled`: loại khỏi `InvoicedAmount` và `TreatmentCount` (nếu step bị hủy), nhưng `Payment`/`Refund` thực tế vẫn giữ nhất quán theo chuẩn cash-flow của Phase 2 (hoặc hiển thị rõ phần Unattributed/Cancelled nếu có).

## 4. Yêu cầu chức năng Phase 3
- **Chỉ số theo từng bác sĩ**:
  - `TreatmentCount`: số `TreatmentStep` có `Status == Completed` và `CompletedAt` trong kỳ.
  - `CompletedTreatmentValue`: tổng `TreatmentStep.Cost` đã hoàn thành trong kỳ.
  - `InvoicedAmount`: doanh thu hóa đơn ròng phát hành trong kỳ gắn với bác sĩ.
  - `CollectedAmount`: tiền thực thu ròng trong kỳ gắn với bác sĩ (đã trừ `RefundAmount`).
  - `RefundAmount`: tổng giá trị hoàn tiền (`>= 0`) gắn với bác sĩ trong kỳ.
- **Dòng tổng hợp "Chưa gán bác sĩ" (`Unattributed`)**: đảm bảo tổng đối soát khớp 100% với Financial Dashboard (Phase 2).
- **Biểu đồ & So sánh**:
  - So sánh hiệu suất giữa các bác sĩ (bar chart ngang giống mockup `image_3.png` — `Doanh thu của y bác sĩ`).
  - Xu hướng doanh thu theo thời gian theo bác sĩ được chọn (hoặc top bác sĩ).
- **Bộ lọc & Bảo mật**:
  - Lọc khoảng thời gian (`today`, `last7days`, `thisMonth`, `lastMonth`, `thisYear`, `custom` — mặc định `thisMonth` theo tài liệu `bao_cao_tai_chinh_extracted.txt`), lọc tùy chọn theo `doctorId`.
  - `ClinicId` lấy từ `ICurrentUser.ClinicId`, kiểm tra quyền `reports.view`.

## 5. Giới hạn dữ liệu lịch sử (Historical Data Limitations)
- Các hóa đơn legacy (`TreatmentStepId == null` trên `InvoiceLine` và `Receipt == null` trên `Payment`) không lưu `DoctorId` trực tiếp.
- **Nguyên tắc**: Không tự nội suy lịch sử bằng tên dịch vụ hay đoán bác sĩ. Các giao dịch lịch sử thiếu liên kết sẽ được gom minh bạch vào mục **Unattributed** và ghi chú rõ trên UI.
