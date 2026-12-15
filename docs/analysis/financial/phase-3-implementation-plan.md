# Phase 3 – Doctor Revenue Statistics: Implementation Plan

## 1. Công thức tổng hợp (Aggregation Formulas)

Với kỳ lọc `[from, to]` (tính theo `AppointmentSchedule.ClinicOffset` UTC+7, quy đổi UTC khi truy vấn):

1. **Treatment Metrics (theo `TreatmentStep`)**:
   - Lọc `TreatmentStep` thuộc `ClinicId`, `Status == Completed`, `CompletedAt` trong `[from, to]`.
   - `doctorId = step.DoctorId ?? plan.DoctorId` (nếu vẫn `null` -> `Unattributed`).
   - `TreatmentCount`: số step hoàn thành.
   - `CompletedTreatmentValue`: $\sum \text{step.Cost}$.

2. **Invoiced Amount (theo `Invoice` hợp lệ)**:
   - Lọc `Invoice` thuộc `ClinicId`, `Status != Cancelled`, `IssuedAt` trong `[from, to]`.
   - Tính mảng giá ròng từng dòng: `netLines = InvoiceAllocation.NetAmounts(lines.Select(l => l.Amount), invoice.DiscountValue)`.
   - Với mỗi dòng `i`: `doctorId = line.DoctorId ?? stepMap[line.TreatmentStepId]?.DoctorId ?? planMap[...]?.DoctorId` (nếu `null` -> `Unattributed`).
   - Cộng `netLines[i]` vào `InvoicedAmount` của `doctorId`.

3. **Collected & Refund Amount (theo `Invoice.Payments`)**:
   - Duyệt toàn bộ `Payment` có `PaidAt` trong `[from, to]` (bao gồm `Refund` có `Amount < 0`):
     - Nếu là **Payment dương** (`Amount > 0`):
       - Nếu `payment.Receipt?.Allocations` có phần tử: phân bổ từng `alloc.Amount` cho `alloc.DoctorId ?? lineDoctorId(alloc.LineIndex) ?? Unattributed`. (Phần dư chưa phân bổ nếu có -> `Unattributed`).
       - Nếu `payment.Receipt == null`: dùng `InvoiceAllocation.PaymentAllocations(invoice)[payment.Id]` để lấy số tiền phân bổ cho từng dòng `i`, gán vào `lineDoctorId(i) ?? Unattributed`.
   - **Edge cases xử lý Payment & Refund**:
     - *1 Receipt nhiều Invoice*: mỗi `Invoice.Payment` chỉ giữ `Amount` và `Receipt.Allocations` của riêng hóa đơn đó -> cộng trực tiếp không bị trùng.
     - *Receipt có phần chưa phân bổ (`unallocatedReceipts`)*: loại trừ khỏi `DoctorRevenue.CollectedAmount` để khớp 100% Phase 2 (`CollectedRevenue`); chỉ xem xét hiển thị như một chỉ số tham khảo riêng ở phạm vi tương lai, không trộn vào doanh thu bác sĩ.
     - *Tổng `Receipt.Allocations` != `Payment.Amount`*:
       - Under-allocated (`allocatedSum < payment.Amount`): giữ nguyên các `alloc.Amount` hợp lệ và đưa `payment.Amount - allocatedSum` vào `Unattributed`.
       - Over-allocated (`allocatedSum > payment.Amount`): không scale/normalize dữ liệu sai; loại bỏ `Receipt.Allocations` không hợp lệ, fallback `InvoiceAllocation` theo dòng hóa đơn (`TreatmentStep` / `InvoiceLine`), nếu fallback không ra kết quả hợp lệ thì đưa toàn bộ `payment.Amount` vào `Unattributed`, và ghi nhận `data-integrity warning`.
     - *`ReceiptAllocation.DoctorId == null`*: fallback `line.DoctorId ?? step.DoctorId ?? plan.DoctorId ?? Unattributed`.
     - *Nhiều Refund trên 1 Payment / Refund khác kỳ / Invoice Cancelled*: sử dụng chính sách reverse-order của `InvoiceAllocation.Replay` / `PaymentAllocations(invoice)` (nhất quán với `PatientFinance`), trừ vào `CollectedAmount` và cộng vào `RefundAmount` của bác sĩ nhận payment gốc tại ngày `Refund.PaidAt` thực tế (kể cả trên hóa đơn `Cancelled`).

4. **Đối soát bắt buộc**:
   - $\sum_{\text{all doctors + unattributed}} \text{InvoicedAmount} == \text{FinancialDashboard.InvoicedRevenue}$
   - $\sum_{\text{all doctors + unattributed}} \text{CollectedAmount} == \text{FinancialDashboard.CollectedRevenue}$

## 2. Backend API Proposal

- **Query**: `GetDoctorRevenueQuery(Guid ClinicId, DateTimeOffset? From = null, DateTimeOffset? To = null, string Preset = "thisMonth", Guid? DoctorId = null)`
- **Endpoint**: `GET /api/v1/reports/doctor-revenue?preset={preset}&from={iso}&to={iso}&doctorId={guid}`
  - Đăng ký trong `ReportEndpoints.cs`, bảo vệ bởi `RequireClinic()` và `DefaultPermissions.System.ViewReports`.
- **Response (`DoctorRevenueReportDto`)**:
  - `clinicId`, `from`, `to`, `preset`
  - `summary`: `totalCompletedTreatments`, `totalCompletedValue`, `totalInvoiced`, `totalCollected`, `totalRefunded`, `unattributedInvoiced`, `unattributedCollected`
  - `doctors`: danh sách `DoctorRevenueItemDto` (`doctorId`, `doctorName`, `specialty`, `treatmentCount`, `completedTreatmentValue`, `invoicedAmount`, `collectedAmount`, `refundAmount`) sắp xếp theo `collectedAmount` giảm dần
  - `chartData`: chuỗi thời gian (`dateKey`, `collectedAmount`, `invoicedAmount`) — lọc theo `doctorId` nếu có chọn bác sĩ.

## 3. Frontend Proposal

- **Route**: `/reports/doctor-revenue` (thêm mục `"Doanh thu y bác sĩ"` trong nhóm `"Tài chính"` của `sidebar.tsx`, yêu cầu quyền `reports.view`).
- **Components** (tái sử dụng `recharts` & bộ lọc thời gian giống `FinancialReportView.tsx`):
  - Bộ lọc thời gian (`today`, `last7days`, `thisMonth`, `lastMonth`, `thisYear`, `custom` — mặc định `thisMonth`) + dropdown lọc theo bác sĩ.
  - KPI tổng quan + cảnh báo minh bạch nếu có khoản `Unattributed` (dữ liệu cũ chưa gắn bác sĩ).
  - Biểu đồ cột ngang so sánh doanh thu giữa các bác sĩ (Recharts `BarChart` layout vertical, khớp mockup `image_3.png`).
  - Biểu đồ xu hướng theo thời gian + bảng chi tiết từng bác sĩ (số ca hoàn thành, giá trị điều trị, hóa đơn, thực thu, hoàn tiền).

## 4. Kế hoạch kiểm thử & Edge Cases

1. **Nhiều bác sĩ trong cùng 1 hóa đơn**: 1 `Invoice` có 2 `InvoiceLine` thuộc 2 bác sĩ khác nhau + giảm giá toàn hóa đơn -> tổng `InvoicedAmount` và `CollectedAmount` không bị nhân đôi, khớp `Invoice.TotalAmount` và `Invoice.PaidAmount`.
2. **Payment & Refund khác kỳ**: Thanh toán ở kỳ trước, hoàn tiền ở kỳ hiện tại -> kỳ hiện tại ghi nhận `RefundAmount` dương và `CollectedAmount` âm đúng cho bác sĩ nhận tiền gốc.
3. **Hóa đơn/dòng không gắn bác sĩ (`Unattributed`) hoặc tổng allocation lệch `Payment.Amount`**: Không tự gán bừa, không làm lệch tổng đối soát với Phase 2.
4. **Một Receipt nhiều Invoice & Nhiều Refund trên một Payment**: Không tính trùng, tổng hợp đúng từng phần trên mỗi hóa đơn và trừ hoàn tiền theo đúng `PaidAt` của từng refund.
5. **Invoice Cancelled nhưng vẫn có Payment/Refund & TreatmentStep Completed**: `TreatmentCount` giữ nguyên theo `TreatmentStep.CompletedAt`, `InvoicedAmount = 0`, `CollectedAmount`/`RefundAmount` phản ánh đúng dòng tiền thực tế.
6. **Clinic isolation & Timezone UTC+7**: Dữ liệu của phòng khám khác bị loại hoàn toàn; ranh giới ngày `00:00..23:59 +07:00` nhất quán trên `CompletedAt`, `IssuedAt`, `PaidAt`.
7. **Test layers**: Unit tests (`DoctorRevenueTests`), MongoDB integration test (`DoctorRevenueRepositoryTests`), và Playwright E2E test.
