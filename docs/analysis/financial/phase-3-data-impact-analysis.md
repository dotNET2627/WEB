# Phase 3 – Doctor Revenue Statistics: Data Impact Analysis

## 1. Hiện trạng Data Model trong Source Code

### 1.1 Entities & Documents hiện có
1. **`Doctor` (`doctors`)**: `Id`, `UserId`, `ClinicId`, `MedicalLicenseNumber`, `Specialty`, `WorkSchedules`. Tên bác sĩ nằm ở `User.FullName` (lấy qua `IPatientDoctorDirectory.GetNamesAsync` hoặc `IUserRepository`).
2. **`TreatmentPlan` (`treatmentPlans`)**: `Id`, `PatientId`, `ClinicId`, `DoctorId` (`Guid?`), `Status`, `EstimatedCost`, `DiscountAmount`, `FinalAmount`.
3. **`TreatmentStep` (`treatmentSteps`)**: `Id`, `TreatmentPlanId`, `ClinicId`, `StepName`, `ServiceId`, `DoctorId` (`Guid?`), `Cost`, `Status` (`NotStarted`, `InProgress`, `Completed`, `Cancelled`), `CompletedAt`.
4. **`Invoice` (`invoices`)**:
   - `InvoiceLine`: `Description`, `Quantity`, `UnitPrice`, `ServiceId`, `ToothNumber`, `TreatmentStepId` (`Guid?`). **Chưa có `DoctorId`**.
   - `Payment`: `Id`, `Amount`, `Method`, `PaidAt`, `RefundedPaymentId`, `Receipt` (`ReceiptDetail?`).
   - `ReceiptDetail.Allocations`: `ReceiptAllocation(LineIndex, Amount, Note, DoctorId, DoctorName, CatalogSale)`.

### 1.2 Khoảng trống dữ liệu & Edge Cases (Data Gaps)
1. **Hóa đơn tạo trực tiếp (`POST /api/v1/invoices`) hoặc dòng dịch vụ lẻ**: `InvoiceLine` chỉ có `TreatmentStepId?`; nếu tạo hóa đơn không qua `TreatmentStep`, không có chỗ lưu bác sĩ thực hiện trên `InvoiceLine`.
2. **Thanh toán trực tiếp (`RecordPaymentHandler` / VietQR) không có `ReceiptDetail`**: Khi `Payment.Receipt == null`, việc quy đổi tiền thu về bác sĩ phải dựa vào `InvoiceLine.TreatmentStepId` (hoặc `InvoiceLine.DoctorId` nếu có).
3. **`unallocatedReceipts` tách khỏi `invoices`**: Khi một phiếu thu (`PatientFinance`) chỉ phân bổ một phần hoặc chưa phân bổ (`UnallocatedReceipt`), phần tiền dư nằm ở collection `unallocatedReceipts` và **không** được `MongoInvoiceRepository.GetForFinancialReportAsync()` trả về.
4. **Một Receipt phân bổ nhiều Invoice**: Trong `PatientFinance`, một `ReceiptId` tạo nhiều `Payment` trên nhiều `Invoice` khác nhau, mỗi `Payment` chỉ chứa phần `Amount` và `Allocations` thuộc hóa đơn đó -> không bị tính trùng khi duyệt `Invoice.Payments`.
5. **Tổng phân bổ không khớp `Payment.Amount` hoặc `ReceiptAllocation.DoctorId == null`**:
   - *Under-allocation* (`allocatedSum < payment.Amount`): không sửa dữ liệu gốc; cộng từng `alloc.Amount` cho bác sĩ tương ứng và đưa phần chênh lệch dương `payment.Amount - allocatedSum` vào `Unattributed`.
   - *Over-allocation* (`allocatedSum > payment.Amount`): không cho phép tổng phân bổ vượt `payment.Amount` (tránh sai lệch đối soát Phase 2). Bỏ qua `Receipt.Allocations` bị lỗi, fallback về `InvoiceAllocation` theo dòng (`TreatmentStep` / `InvoiceLine`), hoặc đưa toàn bộ `payment.Amount` vào `Unattributed` nếu không xác định được dòng, đồng thời đánh dấu cảnh báo toàn vẹn dữ liệu.
6. **Truy vấn `ITreatmentStepRepository` theo Clinic + Khoảng thời gian**: Hiện tại `ITreatmentStepRepository` chỉ có `GetByIdAsync` và `GetByTreatmentPlanIdAsync`; chưa có hàm truy vấn các `TreatmentStep` `Completed` theo `ClinicId` và `CompletedAt` trong khoảng `[from, to]`.

### 1.3 Đồng bộ Timezone (Không hardcode `UTC+7` rải rác)
- `TreatmentStep.CompletedAt`, `Invoice.IssuedAt`, `Payment.PaidAt`, và `Refund.PaidAt` đều lưu `DateTimeOffset` ở UTC trong MongoDB.
- Hiện tại `AppointmentSchedule.ClinicOffset` (`+07:00`) đang là chuẩn chung cho báo cáo (`ClinicDashboard`, `OperationsOverview`, `GetFinancialDashboardHandler`), trong khi `PatientFinance.cs` và `PatientPortalService.cs` vẫn còn hardcode `TimeSpan.FromHours(7)`.
- Quy tắc thống nhất Phase 3: tái sử dụng duy nhất `AppointmentSchedule.ClinicOffset` (hoặc hằng số dùng chung ở `Application.Common`), chuyển `[from, to]` sang UTC để truy vấn MongoDB và chuyển ngược sang `ClinicOffset` khi gom nhóm biểu đồ (`yyyy-MM-dd` / `yyyy-MM`). Frontend gửi preset hoặc ngày theo múi giờ phòng khám (`clinicDate()`).

## 2. Đề xuất mở rộng tối thiểu & an toàn (Minimal Safe Extension)

Không tạo collection mới. Chỉ bổ sung tối thiểu vào mô hình hiện có:

1. **Bổ sung `Guid? DoctorId = null` (optional, `[BsonIgnoreIfNull]`) vào `InvoiceLine` và `InvoiceLineDocument`**:
   - Cho phép gán bác sĩ trực tiếp khi lập hóa đơn dịch vụ lẻ (không qua `TreatmentPlan`).
   - Khi tạo hóa đơn từ `TreatmentStep` (trong `PatientFinance`), tự động điền `DoctorId = step.DoctorId ?? plan.DoctorId` (hoặc giữ fallback lookup qua `TreatmentStepId`).
   - Tương thích ngược 100% với dữ liệu MongoDB cũ (`DoctorId == null` với document cũ).
2. **Bổ sung query method trên `ITreatmentStepRepository` (và `MongoTreatmentStepRepository`)**:
   - `GetCompletedByClinicAsync(Guid clinicId, DateTimeOffset from, DateTimeOffset to, CancellationToken ct)` lọc `ClinicId == clinicId && Status == "Completed" && CompletedAt >= from && CompletedAt <= to`.
   - Bổ sung `GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken ct)` để batch-load `TreatmentStep` cho các `InvoiceLine.TreatmentStepId` (tránh N+1 query).
3. **Không sửa `Doctor` hay `Payment` schema**:
   - `Payment.Receipt.Allocations` đã có `DoctorId`.
   - `Refund` giữ nguyên cấu trúc `RefundedPaymentId` trỏ về `Payment` gốc để truy ngược phân bổ bác sĩ.

## 3. Ảnh hưởng Index MongoDB (Khuyến nghị)
- `treatmentSteps`: index hỗ trợ `{ clinicId: 1, status: 1, completedAt: -1 }`.
- `invoices`: đã có `{ clinicId: 1, issuedAt: -1 }`; truy vấn `GetForFinancialReportAsync` của Phase 2 tái sử dụng được cho Phase 3.
