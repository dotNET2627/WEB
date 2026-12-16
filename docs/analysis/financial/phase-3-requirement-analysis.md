# Phase 3 – Doctor Revenue Statistics: Requirement Analysis

## 1. Mục tiêu & Phạm vi
Thống kê hiệu suất và doanh thu theo từng bác sĩ trong phòng khám (`ClinicId` cô lập), phục vụ quản lý điều trị và đối soát thu chi, không gộp nhầm với hoa hồng/lương bác sĩ (Doctor Compensation/Commission).

## 2. Phân tách khái niệm nghiệp vụ (Critical Business-Rule Analysis)

Trong codebase hiện tại (`TreatmentPlan`, `TreatmentStep`, `Invoice`, `InvoiceLine`, `Payment`, `ReceiptAllocation`), 4 khái niệm sau là **khác nhau hoàn toàn** và phải tách riêng thành các chỉ số độc lập:

| Khái niệm | Định nghĩa nghiệp vụ | Nguồn dữ liệu thực tế | Ghi chú quan trọng |
|---|---|---|---|
| **1. Completed Treatment Value** *(Giá trị điều trị hoàn thành)* | Tổng giá trị hạng mục điều trị do bác sĩ thực hiện đã hoàn thành trong kỳ | `TreatmentStep.Cost` (`Status == Completed`, `CompletedAt` trong kỳ), bác sĩ lấy từ `TreatmentStep.DoctorId ?? TreatmentPlan.DoctorId` | Không phải doanh thu kế toán vì chưa trừ giảm giá hóa đơn (`Invoice.DiscountValue`) và chưa chắc đã lập hóa đơn hoặc thu tiền. `TreatmentPlan.EstimatedCost` chỉ là dự toán ban đầu, không dùng để tính doanh thu. |
| **2. Invoiced Amount by Doctor** *(Doanh thu hóa đơn theo bác sĩ)* | Tổng giá trị ròng trên hóa đơn hợp lệ (`Status != Cancelled`, `IssuedAt` trong kỳ) phân bổ cho từng bác sĩ | `InvoiceLine` + `InvoiceAllocation.NetAmounts(...)` | Chỉ tính được chính xác cho các dòng có `TreatmentStepId` (liên kết `TreatmentStep.DoctorId ?? TreatmentPlan.DoctorId`) hoặc `DoctorId` trên dòng/phiếu thu. Các dòng tự do / legacy không có `TreatmentStepId` và không có `DoctorId` phải xếp vào nhóm **"Chưa phân bổ bác sĩ" (Unattributed)**, **không tự suy đoán**. |
- **3. Collected & Refund Amount by Doctor** *(Thực thu & Hoàn tiền theo bác sĩ)*:
  - `CollectedAmount`: tổng `Payment.Amount` trong kỳ (`Payment.PaidAt` trong `[from, to]`, đã trừ `Refund` có `Amount < 0`) phân bổ cho bác sĩ.
  - `RefundAmount`: tổng giá trị hoàn tiền (`-Refund.Amount >= 0`) có `Refund.PaidAt` trong kỳ gắn với bác sĩ.
  - Nguồn phân bổ: ưu tiên `Receipt.Allocations` (`DoctorId`, `Amount`); nếu `Receipt == null` thì dùng `InvoiceAllocation.PaymentAllocations(invoice)` kết hợp `InvoiceLine` -> `TreatmentStep`. Phần không xác định được bác sĩ đưa vào **Unattributed**.
| **4. Doctor Compensation / Commission** *(Hoa hồng / Chi trả bác sĩ)* | Tỷ lệ % hoặc mức thù lao trả cho bác sĩ | **Chưa có trong Domain** (`Doctor` chưa có trường tỷ lệ hoa hồng/bảng lương) | **Ngoài phạm vi Phase 3** nếu chưa có quy tắc tính hoa hồng được phê duyệt. Không tự định nghĩa công thức hoa hồng. |

## 3. Phân biệt trạng thái `TreatmentStep` vs `Invoice` & Chống tính trùng

- **`TreatmentCount` và `CompletedTreatmentValue` độc lập với trạng thái `Invoice`**:
  - `TreatmentCount` đếm số `TreatmentStep` có `Status == Completed` và `CompletedAt` trong kỳ, **không tự động loại** nếu `Invoice` liên quan bị `Cancelled` (vì bác sĩ đã thực hiện xong thủ thuật lâm sàng; việc hủy hóa đơn là sự kiện tài chính riêng).
  - `CompletedTreatmentValue` = $\sum \text{TreatmentStep.Cost}$ của các step `Completed` đó.
- **`InvoicedAmount` theo trạng thái `Invoice`**:
  - Chỉ tính trên `Invoice` có `Status != Cancelled` và `IssuedAt` trong kỳ, dùng `InvoiceAllocation.NetAmounts` (đã trừ chiết khấu hóa đơn).
- **`CollectedAmount` & `RefundAmount` (Cash-flow-based, nhất quán Phase 2)**:
  - Tính trên tất cả `Payment` / `Refund` có `PaidAt` trong kỳ (kể cả `Invoice` sau đó bị `Cancelled`), không cộng trùng `Invoice.PaidAmount`.
- **Chống tính trùng**:
  - Một `TreatmentStep` chỉ gán cho tối đa 1 bác sĩ chính (`TreatmentStep.DoctorId ?? TreatmentPlan.DoctorId`).
  - Tổng `InvoicedAmount` (tất cả bác sĩ + `Unattributed`) == `FinancialDashboard.InvoicedRevenue`.
  - Tổng `CollectedAmount` (tất cả bác sĩ + `Unattributed`) == `FinancialDashboard.CollectedRevenue`.

- **4. Phạm vi đối soát với `unallocatedReceipts` (Từ Phase 2 — Quy tắc chốt)**:
  - `unallocatedReceipts` được lưu trong collection riêng `unallocatedReceipts`, không nằm trong `invoices` và **không** được tính vào `FinancialDashboard.CollectedRevenue` (Phase 2).
  - **Quy tắc Phase 3**: Giữ `unallocatedReceipts` **loại trừ khỏi `DoctorRevenue.CollectedAmount`** để tổng đối soát khớp 100% với Phase 2. Trong phạm vi tương lai có thể hiển thị thêm một chỉ số tham khảo tách biệt hoàn toàn (informational metric), không bao giờ gộp vào doanh thu bác sĩ.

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

## 6. Quyết định nghiệp vụ đã chốt (Finalized Implementation Rules)
1. **Refund Allocation (Đã chốt)**: Sử dụng chính sách **reverse-order của `InvoiceAllocation.Replay` / `PaymentAllocations(invoice)`** (trừ hoàn tiền từ dòng cuối lên dòng đầu theo thứ tự append của `Payments`) để đồng nhất 100% với số dư dòng trên `PatientFinance`. Không áp dụng proportional allocation riêng lẻ cho Phase 3.
2. **Allocation Mismatch (Đã chốt)**:
   - *Under-allocation* (`allocatedSum < payment.Amount`): giữ nguyên các `Receipt.Allocations` hợp lệ, đưa phần chênh lệch `payment.Amount - allocatedSum` vào `Unattributed`.
   - *Over-allocation* (`allocatedSum > payment.Amount`): không tự động scale/normalize; loại bỏ `Receipt.Allocations` không hợp lệ đó, fallback sang `InvoiceAllocation` theo dòng hóa đơn (`TreatmentStep` / `InvoiceLine`), nếu fallback không ra phân bổ hợp lệ thì đưa toàn bộ `payment.Amount` vào `Unattributed`, đồng thời ghi nhận cảnh báo toàn vẹn dữ liệu (`data-integrity warning`).
3. **`UnallocatedReceipt` (Đã chốt)**: Loại trừ khỏi `DoctorRevenue.CollectedAmount` để nhất quán với Phase 2 (`CollectedRevenue`). Có thể hiển thị như chỉ số tham khảo riêng ở phạm vi tương lai, không trộn vào doanh thu bác sĩ.
4. **Timezone (Đã chốt)**: Dùng duy nhất `AppointmentSchedule.ClinicOffset` làm nguồn cấu hình múi giờ cho biên độ lọc `[from, to]` và gom nhóm biểu đồ của `CompletedAt`, `IssuedAt`, `PaidAt`. Không tạo thêm hằng số `TimeSpan.FromHours(7)` hardcode mới.

*(Tất cả các câu hỏi nghiệp vụ trọng yếu đã được chốt. Phase 3 sẵn sàng để triển khai.)*
