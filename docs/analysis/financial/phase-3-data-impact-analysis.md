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

### 1.2 Khoảng trống dữ liệu (Data Gaps)
1. **Hóa đơn tạo trực tiếp (`POST /api/v1/invoices`) hoặc dòng dịch vụ lẻ**: `InvoiceLine` chỉ có `TreatmentStepId?`; nếu tạo hóa đơn không qua `TreatmentStep`, không có chỗ lưu bác sĩ thực hiện trên `InvoiceLine`.
2. **Thanh toán trực tiếp (`RecordPaymentHandler` / VietQR) không có `ReceiptDetail`**: Khi `Payment.Receipt == null`, việc quy đổi tiền thu về bác sĩ phải dựa vào `InvoiceLine.TreatmentStepId` (hoặc `InvoiceLine.DoctorId` nếu có).
3. **Truy vấn `ITreatmentStepRepository` theo Clinic + Khoảng thời gian**: Hiện tại `ITreatmentStepRepository` chỉ có `GetByIdAsync` và `GetByTreatmentPlanIdAsync`; chưa có hàm truy vấn các `TreatmentStep` `Completed` theo `ClinicId` và `CompletedAt` trong khoảng `[from, to]`.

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
