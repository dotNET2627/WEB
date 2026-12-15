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
     - Nếu là **Refund** (`Amount < 0`, `RefundedPaymentId != null`):
       - Lấy phân bổ theo bác sĩ của `Payment` gốc (`RefundedPaymentId`) và phân bổ `-payment.Amount` theo đúng thứ tự/tỷ lệ (tương tự `InvoiceAllocation.Replay`), trừ vào `CollectedAmount` và cộng vào `RefundAmount` của bác sĩ tương ứng tại ngày `payment.PaidAt`.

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
3. **Hóa đơn/dòng không gắn bác sĩ (`Unattributed`)**: Không tự gán bừa, không làm lệch tổng đối soát với Phase 2.
4. **Clinic isolation**: Dữ liệu của phòng khám khác bị loại hoàn toàn.
5. **Test layers**: Unit tests (`DoctorRevenueTests`), MongoDB integration test (`DoctorRevenueRepositoryTests`), và Playwright E2E test.
