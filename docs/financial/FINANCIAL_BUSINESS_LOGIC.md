# TÀI LIỆU PHÂN TÍCH NGHIỆP VỤ TÀI CHÍNH — DENTAL MANAGEMENT SYSTEM

> **Phạm vi:** Toàn bộ nghiệp vụ tài chính hiện có trong repository `dotNET2627/WEB` (Backend .NET 10 / MongoDB + Frontend Next.js 16).  
> **Nguyên tắc:** Mọi công thức, luồng xử lý, trạng thái và giới hạn dưới đây đều được đối chiếu trực tiếp từ source code thực tế. Những điểm chưa có căn cứ rõ ràng hoặc cần chốt nghiệp vụ được đánh dấu tường minh là `UNKNOWN` hoặc `NEED BUSINESS CONFIRMATION`.

---

## Mục lục

- [A. Tổng quan kiến trúc tài chính](#a-tổng-quan-kiến-trúc-tài-chính)
  - [A.1. Cấu trúc module theo Clean Architecture & CQRS](#a1-cấu-trúc-module-theo-clean-architecture--cqrs)
  - [A.2. Danh mục Entity, Collection MongoDB & Quan hệ dữ liệu](#a2-danh-mục-entity-collection-mongodb--quan-hệ-dữ-liệu)
  - [A.3. Entity tạo dữ liệu vs Entity tham chiếu dữ liệu](#a3-entity-tạo-dữ-liệu-vs-entity-tham-chiếu-dữ-liệu)
  - [A.4. Sơ đồ luồng dữ liệu tài chính tổng thể](#a4-sơ-đồ-luồng-dữ-liệu-tài-chính-tổng-thể)
  - [A.5. Phân quyền (RBAC) & Cô lập dữ liệu theo phòng khám (Clinic Isolation)](#a5-phân-quyền-rbac--cô-lập-dữ-liệu-theo-phòng-khám-clinic-isolation)
  - [A.6. Tổng quan giao diện Frontend tài chính](#a6-tổng-quan-giao-diện-frontend-tài-chính)
- [B. Phân tích chi tiết từng nghiệp vụ](#b-phân-tích-chi-tiết-từng-nghiệp-vụ)
  - [B.1. Invoice (Hóa đơn)](#b1-invoice-hóa-đơn)
  - [B.2. Payment & Refund (Thanh toán & Hoàn tiền)](#b2-payment--refund-thanh-toán--hoàn-tiền)
  - [B.3. Receipt Allocation & Patient Finance (Phân bổ phiếu thu & Tiền chưa phân bổ)](#b3-receipt-allocation--patient-finance-phân-bổ-phiếu-thu--tiền-chưa-phân-bổ)
  - [B.4. Expense (Quản lý chi phí)](#b4-expense-quản-lý-chi-phí)
  - [B.5. Treatment & Doctor Revenue (Điều trị & Doanh thu bác sĩ)](#b5-treatment--doctor-revenue-điều-trị--doanh-thu-bác-sĩ)
  - [B.6. Các phân hệ tài chính bổ trợ (Cashier Shift, Insurance Claim, Discount Promo)](#b6-các-phân-hệ-tài-chính-bổ-trợ-cashier-shift-insurance-claim-discount-promo)
- [C. Financial Dashboard & Hệ thống báo cáo tài chính](#c-financial-dashboard--hệ-thống-báo-cáo-tài-chính)
  - [C.1. Phân biệt các khái niệm chỉ số tài chính](#c1-phân-biệt-các-khái-niệm-chỉ-số-tài-chính)
  - [C.2. Financial Dashboard (Phase 2 — `GET /api/v1/reports/financial-dashboard`)](#c2-financial-dashboard-phase-2--get-apiv1reportsfinancial-dashboard)
  - [C.3. Financial Report / Sổ quỹ chi tiết (`GET /api/v1/reports/financial`)](#c3-financial-report--sổ-quỹ-chi-tiết-get-apiv1reportsfinancial)
  - [C.4. Doctor Revenue Statistics (Phase 3 — `GET /api/v1/reports/doctor-revenue`)](#c4-doctor-revenue-statistics-phase-3--get-apiv1reportsdoctor-revenue)
  - [C.5. Các báo cáo vận hành & tổng quan khác](#c5-các-báo-cáo-vận-hành--tổng-quan-khác)
  - [C.6. Bảng đối chiếu công thức giữa các báo cáo](#c6-bảng-đối-chiếu-công-thức-giữa-các-báo-cáo)
- [D. Phân tích tình huống nghiệp vụ thực tế](#d-phân-tích-tình-huống-nghiệp-vụ-thực-tế)
- [E. Tổng hợp quy tắc và ràng buộc quan trọng](#e-tổng-hợp-quy-tắc-và-ràng-buộc-quan-trọng)
- [F. Các vấn đề, rủi ro và điểm cần xác nhận với Business Owner](#f-các-vấn-đề-rủi-ro-và-điểm-cần-xác-nhận-với-business-owner)

---

## A. Tổng quan kiến trúc tài chính

### A.1. Cấu trúc module theo Clean Architecture & CQRS

Hệ thống tài chính tuân theo Clean Architecture 4 lớp ở Backend (.NET 10, MongoDB.Driver `3.14.1`, Minimal APIs) và Next.js 16 App Router ở Frontend:

| Tầng | Thư mục / Thành phần chính | Trách nhiệm |
|---|---|---|
| **Domain** | `src/DentalManagement.Domain/Billing/` (`Invoice`, `CashierShift`, `BankTransferReceipt`, `VietQrHelper`)<br>`src/DentalManagement.Domain/Financial/` (`Expense`, `ExpenseCategory`)<br>`src/DentalManagement.Domain/Insurance/` (`InsuranceClaim`, `InsuranceClaimItem`)<br>`src/DentalManagement.Domain/Promotions/` (`DiscountPromo`)<br>`src/DentalManagement.Domain/Treatments/` (`TreatmentPlan`, `TreatmentStep`) | Định nghĩa Aggregate/Entity, Value Object, Enum, công thức tính toán cốt lõi và bất biến trạng thái (invariants). Không phụ thuộc hạ tầng. |
| **Application** | `src/DentalManagement.Application/Invoices/` (Commands/Queries, `InvoiceAllocation`, `PatientFinance`, `RecordRefundService`, `TransferReconciliation`, `Reports/GetFinancialReport`)<br>`src/DentalManagement.Application/Expenses/`<br>`src/DentalManagement.Application/Billing/Shifts/`<br>`src/DentalManagement.Application/Insurance/`<br>`src/DentalManagement.Application/Promotions/`<br>`src/DentalManagement.Application/Treatments/`<br>`src/DentalManagement.Application/Reports/` (`FinancialDashboard`, `DoctorRevenue`, `OperationsOverview`, `ClinicDashboard`) | Điều phối use-case theo mô hình CQRS (`ICommandHandler`, `IQueryHandler` và Application Services như `PatientFinance`, `RecordRefundService`, `TransferReconciliation`), kiểm tra quyền/tồn tại thực thể, điều phối transaction (`ITransactionRunner`) và tổng hợp báo cáo. |
| **Infrastructure** | `src/DentalManagement.Infrastructure/Persistence/` (`MongoDatabaseContext`, `CollectionNames`, `MongoSerializationConfiguration`, `Documents/*`, `Mappings/*`, `Repositories/*`, `Indexes/MongoIndexInitializer`)<br>`src/DentalManagement.Infrastructure/Transactions/MongoTransactionRunner.cs`<br>`src/DentalManagement.Infrastructure/Services/Analytics/` (`MongoClinicDashboard`, `MongoClinicalAnalyticsService`) | Ánh xạ BSON, truy vấn MongoDB, khởi tạo index, chạy transaction replica-set (`rs0`), lưu file ảnh phiếu thu (`IFileStorage`), đồng hồ hệ thống (`SystemClock`). |
| **API** | `src/DentalManagement.Api/Endpoints/` (`InvoiceEndpoints`, `TransferReconciliationEndpoints`, `ExpenseEndpoints`, `CashierShiftEndpoints`, `InsuranceClaimEndpoints`, `PromotionEndpoints`, `TreatmentPlanEndpoints`, `TreatmentStepEndpoints`, `ReportEndpoints`, `AnalyticsEndpoints`) | Khai báo HTTP routes (`/api/v1/...`), áp dụng xác thực JWT (`StaffTokenValidation`), phân quyền RBAC (`PermissionAuthorizationHandler`), bắt buộc `ClinicId` (`.RequireClinic()`), ánh xạ `Result` sang HTTP status code / `ProblemDetails`. |
| **Frontend** | `frontend/src/features/billing/`, `frontend/src/features/reports/`, `frontend/src/features/patients/` (`PatientFinanceTab`, `PatientReceiptForm`), `frontend/src/features/insurance/` *(orphaned)*, `frontend/src/services/*`, `frontend/src/types/*` | Giao diện lập hóa đơn, thu tiền, hoàn tiền, đối soát VietQR, sổ thu theo bệnh nhân, báo cáo tài chính, biểu đồ doanh thu bác sĩ; gọi API qua `apiClient` với Bearer token và auto-refresh. |

---

### A.2. Danh mục Entity, Collection MongoDB & Quan hệ dữ liệu

```mermaid
erDiagram
    Clinic ||--o{ Invoice : "ClinicId"
    Clinic ||--o{ Expense : "ClinicId"
    Clinic ||--o{ CashierShift : "ClinicId"
    Clinic ||--o{ InsuranceClaim : "ClinicId"
    Clinic ||--o{ TreatmentPlan : "ClinicId"
    Clinic ||--o{ TreatmentStep : "ClinicId"
    Clinic ||--o{ BankTransferReceipt : "ClinicId"
    Clinic ||--o{ UnallocatedReceipt : "ClinicId"

    Patient ||--o{ Invoice : "PatientId"
    Patient ||--o{ TreatmentPlan : "PatientId"
    Patient ||--o{ InsuranceClaim : "PatientId"
    Patient ||--o{ UnallocatedReceipt : "PatientId"

    TreatmentPlan ||--o{ TreatmentStep : "TreatmentPlanId"
    TreatmentPlan }o--o| Doctor : "DoctorId"
    TreatmentPlan }o--o| DiscountPromo : "DiscountPromoId"

    TreatmentStep }o--o| Doctor : "DoctorId"
    TreatmentStep }o--o| Service : "ServiceId"

    Invoice ||--|{ InvoiceLine : "embedded lines"
    Invoice ||--o{ Payment : "embedded payments"
    Invoice }o--o| Appointment : "AppointmentId"

    InvoiceLine }o--o| TreatmentStep : "TreatmentStepId"
    InvoiceLine }o--o| Service : "ServiceId"
    InvoiceLine }o--o| Doctor : "DoctorId"

    Payment ||--o| ReceiptDetail : "embedded Receipt"
    Payment }o--o| Payment : "RefundedPaymentId"
    ReceiptDetail ||--o{ ReceiptAllocation : "embedded Allocations"
    ReceiptAllocation }o--o| Doctor : "DoctorId"

    BankTransferReceipt }o--o| Invoice : "InvoiceId"
    BankTransferReceipt }o--o| Payment : "PaymentId (unique)"
    InsuranceClaim }o--o| Invoice : "InvoiceId"
```

#### Bảng ánh xạ MongoDB Collections (Persistence thực tế)

Nguồn: `src/DentalManagement.Infrastructure/Persistence/CollectionNames.cs`, `MongoDatabaseContext.cs`, `MongoSerializationConfiguration.cs:7-20`, `Documents/*`.

| Entity / Khái niệm | Collection MongoDB | Document / Record lưu trữ | Kiểu lưu `decimal` | Ghi chú BSON & Khả năng tương thích |
|---|---|---|---|---|
| `Invoice` (+ `InvoiceLine`, `Payment`, `ReceiptDetail`, `ReceiptAllocation`) | `"invoices"` (`CollectionNames.cs:28`) | `InvoiceDocument` (`InvoiceDocument.cs:5-63`) | **String** | Top-level camelCase (`clinicId`, `issuedAt`, `payments`), nhưng embedded `InvoiceLineDocument`, `PaymentDocument`, `ReceiptDetail`, `ReceiptAllocation` là **PascalCase** (`Amount`, `PaidAt`, `Reference`, `DoctorId`). Hỗ trợ hóa đơn cũ thiếu `DoctorId`/`TreatmentStepId`/`Receipt`. |
| `UnallocatedReceipt` | `"unallocatedReceipts"` *(hardcode tại `MongoInvoiceRepository.cs:22-23`, không đăng ký trong `CollectionNames.cs`)* | Application record `UnallocatedReceipt` (`IInvoiceRepository.cs:6`) | **String** | Lưu trực tiếp PascalCase (`_id`, `ClinicId`, `PatientId`, `Revision`, `Payment`). Không có mapper, không có index. |
| `BankTransferReceipt` | `"bankTransferReceipts"` (`CollectionNames.cs:29`) | `BankTransferReceiptDocument` (`BankTransferReceiptDocument.cs:5-16`) | **String** | `_id` là `string` SHA-256 của `BankBin:AccountNumber:Reference`. PascalCase. Có partial unique index `uq_bank_transfer_payment` trên `PaymentId`. |
| `Expense` | `"expenses"` (`CollectionNames.cs:37`) | `ExpenseDocument` (`ExpenseDocument.cs:5-33`) | **String** | camelCase (`clinicId`, `category`, `amount`, `expenseDate`, `status`). Chưa có index. |
| `CashierShift` | `"cashierShifts"` (`CollectionNames.cs:33`) | `CashierShiftDocument` (`CashierShiftDocument.cs:5-54`) | **String** | camelCase. Chưa có index và chưa có ràng buộc unique 1 ca `Open`/thu ngân. |
| `InsuranceClaim` | `"insuranceClaims"` (`CollectionNames.cs:32`) | `InsuranceClaimDocument` (`InsuranceClaimDocument.cs:5-77`) | **String** | Top-level camelCase; embedded `InsuranceClaimItemDocument` là PascalCase. Chưa có index. |
| `DiscountPromo` | `"discountPromos"` (`CollectionNames.cs:31`) | `DiscountPromoDocument` (`DiscountPromoDocument.cs:6-57`) | **Decimal128** | **Toàn hệ thống (không có `ClinicId`)**. `DiscountType` và `Scope` lưu dạng `int`. Chưa có unique index trên `code`. |
| `TreatmentPlan` | `"treatmentPlans"` (`CollectionNames.cs:18`) | `TreatmentPlanDocument` (`TreatmentPlanDocument.cs:5-66`) | **String** | Chứa `estimatedCost`, `totalOriginalCost`, `discountAmount`, `finalAmount`, `promotionCode`. |
| `TreatmentStep` | `"treatmentSteps"` (`CollectionNames.cs:19`) | `TreatmentStepDocument` (`TreatmentStepDocument.cs:5-42`) | **String** | Có index `ix_treatment_steps_clinic_status_completed_at` (`MongoIndexInitializer.cs:277-285`). |
| `TreatmentProgress` | `"treatmentProgress"` *(const tại `MongoTreatmentProgressRepository.cs:12`)* | `TreatmentProgressEntry` (`TreatmentProgressService.cs:11-13`) | N/A | Nhật ký lâm sàng có `Version` (Guid) — **không có giá trị tiền tệ**, không vào báo cáo tài chính. |
| `Service` | `"services"` (`CollectionNames.cs:20`) | `ServiceDocument` (`ServiceDocument.cs:6-36`) | **Decimal128** | Toàn hệ thống (không có `ClinicId`). Dùng làm danh mục đơn giá cho hóa đơn & bán dịch vụ tại quầy. |

> **Lưu ý serialization quan trọng (`MongoSerializationConfiguration.cs:7-20`):** Hệ thống chỉ đăng ký `GuidSerializer(GuidRepresentation.Standard)`. Không có `DecimalSerializer` hay `DateTimeOffsetSerializer` toàn cục nên: (1) `decimal` trên phần lớn chứng từ tài chính lưu dưới dạng BSON `String` (chỉ `DiscountPromo` và `Service` có `[BsonRepresentation(BsonType.Decimal128)]`); (2) `DateTimeOffset` lưu dưới dạng mảng BSON 2 phần tử `[utcTicks, offsetMinutes]`.

---

### A.3. Entity tạo dữ liệu vs Entity tham chiếu dữ liệu

| Phân loại | Entities | Vai trò trong hệ thống tài chính |
|---|---|---|
| **Entity tạo sự kiện tài chính (Source of Truth)** | `Invoice` (+ embedded `InvoiceLine`, `Payment`, `ReceiptDetail`, `ReceiptAllocation`), `UnallocatedReceipt`, `Expense`, `BankTransferReceipt`, `InsuranceClaim`, `CashierShift` | Sinh ra công nợ, doanh thu hóa đơn, dòng tiền thu/hoàn trả, chi phí vận hành, đối soát chuyển khoản, chốt ca thu ngân và bồi thường bảo hiểm. |
| **Entity lâm sàng sinh giá trị điều trị** | `TreatmentPlan`, `TreatmentStep` | Tạo giá trị điều trị hoàn thành (`TreatmentStep.Cost`, `CompletedAt`) làm đầu vào cho Doctor Revenue và tự sinh hóa đơn `KH-*` khi thu tiền qua `PatientFinance`. |
| **Entity tham chiếu (Master / Context Data)** | `Clinic`, `Patient`, `Doctor`, `User`, `Role`, `Appointment`, `Service`, `DiscountPromo` | Cung cấp ngữ cảnh cô lập chi nhánh (`ClinicId`), định danh bệnh nhân/bác sĩ/thu ngân, đơn giá dịch vụ chuẩn và chính sách khuyến mãi. |

---

### A.4. Sơ đồ luồng dữ liệu tài chính tổng thể

```mermaid
flowchart LR
    subgraph Clinical["Lâm sàng & Danh mục"]
        TP["TreatmentPlan / TreatmentStep"]
        SVC["Service Catalog"]
        PROMO["DiscountPromo"]
    end

    subgraph Billing["Lập hóa đơn & Thu tiền"]
        INV["Invoice (lines + payments)"]
        PF["PatientFinance (Collect / ChangeReceipt)"]
        UNALLOC["UnallocatedReceipt (collection riêng)"]
        VIETQR["VietQR / BankTransferReceipt"]
        INS["InsuranceClaim (Approve -> Paid)"]
    end

    subgraph Ops["Chi phí & Thu ngân"]
        EXP["Expense (Active / Cancelled)"]
        SHIFT["CashierShift (Open -> Closed)"]
    end

    subgraph Reports["Báo cáo & Dashboard"]
        DASH["Financial Dashboard (Phase 2)"]
        FREP["Financial Report (Sổ quỹ)"]
        DREV["Doctor Revenue (Phase 3)"]
        OVW["Operations Overview & Clinic Dashboard"]
    end

    TP -->|"KH-* auto-invoice khi thu tiền"| PF
    SVC -->|"DV-* catalog sale hoặc CreateInvoice"| INV
    SVC --> PF
    PROMO -->|"ApplyPromotion"| INV
    PROMO -->|"ApplyPromotion (không tăng UsedCount)"| TP

    PF -->|"Payment + ReceiptAllocation"| INV
    PF -->|"Phần dư chưa phân bổ"| UNALLOC
    VIETQR -->|"ReceiveAsync / ResolveAsync"| INV
    INS -->|"Auto RegisterPayment (Insurance)"| INV

    INV -->|"IssuedAt / Payments / OutstandingDebt"| DASH
    INV -->|"Payments / Invoices / Debtors"| FREP
    INV -->|"Lines + Replay Payments/Refunds"| DREV
    INV -->|"Payments / Debt"| OVW
    INV -->|"Payments trong [StartedAt, now]"| SHIFT

    TP -->|"Completed TreatmentStep"| DREV
    TP -->|"Completed TreatmentStep"| OVW
    EXP -->|"Active ExpenseDate"| DASH
```

> **Điểm mấu chốt trên sơ đồ:** `UnallocatedReceipt` (khoản thu chưa phân bổ) được lưu ở collection `"unallocatedReceipts"` tách biệt và **hiện KHÔNG chảy vào bất kỳ báo cáo nào** (`FinancialDashboard`, `FinancialReport`, `DoctorRevenue`, `OperationsOverview`, `CashierShift`).

---

### A.5. Phân quyền (RBAC) & Cô lập dữ liệu theo phòng khám (Clinic Isolation)

- **Xác thực & kiểm tra phiên sống (`src/DentalManagement.Api/Security/StaffTokenValidation.cs:10-40`):** Mọi request đều xác thực JWT `sub` + `clinicId`, đọc trực tiếp `User` và `Roles` từ MongoDB để kiểm tra `IsActive`, `SessionVersion`, và đối chiếu quyền trong token khớp DB.
- **SuperAdmin Bypass (`src/DentalManagement.Api/Security/PermissionAuthorizationHandler.cs:20,24-26`):** Role `SuperAdmin` tự động vượt qua mọi policy permission.
- **Clinic Isolation (`src/DentalManagement.Api/Extensions/EndpointConventionBuilderExtensions.cs:11-31`):** Filter `.RequireClinic()` chặn request có `ICurrentUser.ClinicId` rỗng/null (HTTP 403). Tất cả endpoint tài chính lấy `ClinicId` từ `user.ClinicId!.Value` (từ JWT), bỏ qua `clinicId` client gửi lên — **ngoại trừ 3 endpoint tài chính của `TreatmentPlan` và 3 handler ghi của `TreatmentStep` đang bị thiếu kiểm tra `ClinicId` (xem mục F.2)**.

| Nhóm chức năng | Quyền yêu cầu (`DefaultPermissions.cs`) | SuperAdmin | Doctor | Receptionist (seed mới) |
|---|---|:---:|:---:|:---:|
| Xem hóa đơn / VietQR / Tài chính BN | `invoices.read` (+ `patients.read`) | ✅ | ❌ | ✅ |
| Tạo / Hủy hóa đơn | `invoices.create` | ✅ | ❌ | ✅ |
| Thu tiền / Đối soát VietQR | `invoices.pay` (+ `invoices.read`) | ✅ | ❌ | ✅ |
| Hoàn tiền / Sửa & Xóa phiếu thu | `invoices.refund` (+ `invoices.pay`) | ✅ | ❌ | ❌ |
| Quản lý chi phí (CRUD) | `expenses.read/create/update/delete` | ✅ | ❌ | ❌ |
| Ca thu ngân (Xem / Mở & Đóng) | `shifts.read`, `shifts.manage` | ✅ | ❌ | ❌ |
| Bảo hiểm (Xem / Tạo / Cập nhật) | `insurance.read/create/update` | ✅ | ❌ | ❌ |
| Khuyến mãi (Tạo / Sửa / Xóa) | `settings.manage` *(đọc & validate: mọi user đăng nhập)* | ✅ | ❌ | ❌ |
| Báo cáo tài chính & Doanh thu BS | `reports.view` | ✅ | ❌ | ❌ |
| Tổng hợp toàn chuỗi (Admin) | `SuperAdmin` + `reports.view` | ✅ | ❌ | ❌ |

*(Nguồn seed role: `src/DentalManagement.Api/HostedServices/DatabaseSeedHostedService.cs:45-132`. Lưu ý: nhánh `else` sync role `Receptionist` đã tồn tại ở dòng 119–132 không tự bổ sung `invoices.read/create/pay`.)*

---

### A.6. Tổng quan giao diện Frontend tài chính

Nguồn: `frontend/src/components/layout/sidebar.tsx:66-74`, `frontend/src/app/(dashboard)/`, `frontend/src/features/`.

| Chức năng | Route Frontend | Component chính | Trạng thái thực tế |
|---|---|---|---|
| Danh sách & tạo hóa đơn / thu tiền | `/invoices` | `InvoiceListView`, `CreateInvoiceModal`, `RecordPaymentModal` | Đã triển khai (thiếu `doctorId` trên dòng hóa đơn khi tạo tay; thiếu guard `hasPermission` ở nút tạo/thu/hủy). |
| Chi tiết hóa đơn, hoàn tiền, in A4/K80 | `/invoices/[id]` | `InvoiceDetail`, `RecordRefundForm`, `InvoicePrintModal` | Đã triển khai (in A4/K80 hardcode tên/địa chỉ phòng khám mẫu). |
| Đối soát chuyển khoản VietQR | `/invoices/reconciliation` | `BankTransferReconciliationView` | Đã triển khai đầy đủ + `AbortController` + guard `invoices.read && invoices.pay`. |
| Sổ thu tiền & phân bổ theo bệnh nhân | `/patients/[id]?tab=finance` | `PatientFinanceTab`, `PatientReceiptForm`, `ReceiptActionDialog` | Đã triển khai đầy đủ (hỗ trợ ảnh JPEG, chọn bước điều trị `KH-*`, bán dịch vụ `DV-*`, sửa/xóa phiếu thu theo `version`). |
| Financial Dashboard (Phase 2) + Sổ quỹ | `/reports/financial` | `FinancialReportView`, `FinancialDashboardCharts` | Đã triển khai đầy đủ (gọi song song `/reports/financial` & `/reports/financial-dashboard` cùng `AbortController`). |
| Doanh thu y bác sĩ (Phase 3) | `/reports/doctor-revenue` | `DoctorRevenueView` | Đã triển khai đầy đủ (KPI, 2 biểu đồ, bảng bác sĩ + dòng Unattributed, gửi `YYYY-MM-DD` cho backend xử lý theo `ClinicOffset`). |
| Cổng bệnh nhân xem hóa đơn | `/portal/invoices` | `PortalInvoicesPage` | Đã triển khai (chỉ đọc). |
| **Quản lý Chi phí (Phase 1)** | **KHÔNG CÓ ROUTE** | **Không có UI / service / type** | Chỉ có Backend API (`/api/v1/expenses`) và hiển thị tổng chi phí/biểu đồ tròn trong Financial Dashboard. |
| **Ca thu ngân (Cashier Shifts)** | **KHÔNG CÓ ROUTE** | `CashierShiftView.tsx`, `shift-service.ts` *(orphaned)* | Code component có sẵn nhưng không được mount vào bất kỳ trang nào trong `frontend/src/app/`. |
| **Bảo hiểm (Insurance Claims)** | **KHÔNG CÓ ROUTE** | `InsuranceClaimListView.tsx`, `insurance-service.ts` *(orphaned)* | Code component có sẵn nhưng không được mount vào bất kỳ trang nào trong `frontend/src/app/`. |
| **Quản lý công nợ (Phase 4) & Phiếu thu độc lập (Phase 5)** | **KHÔNG CÓ ROUTE** | Chưa triển khai | Công nợ hiện chỉ xem dạng tab trong `/reports/financial` và `/dashboard`; phiếu thu chỉ thao tác trong hồ sơ từng bệnh nhân. |

---

## B. Phân tích chi tiết từng nghiệp vụ

### B.1. Invoice (Hóa đơn)

**Source chính:** `src/DentalManagement.Domain/Billing/Invoice.cs`, `src/DentalManagement.Application/Invoices/CreateInvoice/*`, `GetInvoice/*`, `ListInvoices/*`, `CancelInvoice/*`, `src/DentalManagement.Api/Endpoints/InvoiceEndpoints.cs`.

#### Trạng thái vòng đời hóa đơn

```mermaid
stateDiagram-v2
    [*] --> Unpaid : "CreateInvoice / PatientFinance auto-issue"
    Unpaid --> PartiallyPaid : "RegisterPayment (0 < Paid < Total - 0.01)"
    Unpaid --> Paid : "RegisterPayment (Outstanding <= 0.01)"
    Unpaid --> Cancelled : "Cancel()"

    PartiallyPaid --> Paid : "RegisterPayment (Outstanding <= 0.01)"
    PartiallyPaid --> Unpaid : "RecordRefund / CorrectPayment (PaidAmount <= 0)"
    PartiallyPaid --> Cancelled : "Cancel() (giữ nguyên Payments!)"

    Paid --> PartiallyPaid : "RecordRefund (PaidAmount > 0) / CorrectPayment"
    Paid --> Unpaid : "RecordRefund (PaidAmount <= 0) / CorrectPayment(null)"

    Cancelled --> Cancelled : "RecordRefund (được phép, giữ trạng thái Cancelled)"
```

#### B.1.1. Tạo hóa đơn (`POST /api/v1/invoices`) & Tính tổng tiền
1. **Mục đích nghiệp vụ:** Phát hành chứng từ yêu cầu thanh toán cho bệnh nhân gồm 1 hoặc nhiều dòng dịch vụ (`InvoiceLine`), kèm giảm giá thủ công hoặc mã khuyến mãi (`DiscountPromo`).
2. **Điều kiện thực hiện:** Người dùng có `ClinicId` hợp lệ (`.RequireClinic()`) và quyền `invoices.create` (`InvoiceEndpoints.cs:62-86`).
3. **Input / Output:**
   - Input (`CreateInvoiceRequest`, `InvoiceEndpoints.cs:200-217`): `PatientId`, `AppointmentId?`, `Lines[]` (`Description`, `Quantity`, `UnitPrice`, `ServiceId?`, `ToothNumber?`, `DoctorId?`), `DiscountAmount`, `DiscountPercent`, `PromoCode?`, `Notes?`. *(Lưu ý: `CreateInvoiceRequest` không nhận `TreatmentStepId` — trường này chỉ được gán khi `PatientFinance` tự phát hành hóa đơn `KH-*`.)*
   - Output: HTTP `201 Created` `{ id, invoiceNumber }`.
4. **Luồng xử lý (`CreateInvoiceHandler.cs:32-132`):**
   - Kiểm tra `Lines.Count > 0`; kiểm tra bệnh nhân tồn tại trong `ClinicId`; nếu có `AppointmentId` kiểm tra khớp `(ClinicId, PatientId)`; kiểm tra mọi `DoctorId` khác null phải là bác sĩ thuộc `ClinicId` (`L54-65`).
   - Kiểm tra không dùng đồng thời `PromoCode` với `DiscountAmount > 0` hoặc `DiscountPercent > 0` (`L67-70`).
   - Trong MongoDB transaction (`_tx.ExecuteAsync`, `L72-92`): sinh số hóa đơn `HD-YYYYMM-NNNN` (`GenerateNextInvoiceNumberAsync`), tạo `Invoice`, gọi `AddLine` cho từng dòng, gọi `ApplyPromotionAsync` (nếu có `PromoCode`) hoặc `SetDiscount`, sau đó lưu `invoices.AddAsync`.
5. **Entity & Field bị ảnh hưởng:**
   - Tạo mới `InvoiceDocument` trong `"invoices"` (`Status = Unpaid`, `IssuedAt = UtcNow`, `Lines`, `DiscountAmount`/`DiscountPercent`/`AppliedPromoCode`).
   - Nếu dùng `PromoCode`: tăng `DiscountPromoDocument.usedCount` (`$inc: +1`) trong `"discountPromos"`.
6. **Quy tắc tính toán (`Invoice.cs:54-60`):**
   - Dòng hóa đơn: `InvoiceLine.Amount = Quantity * UnitPrice` (`Invoice.cs:263`).
   - Tạm tính: `SubTotal = SUM(Lines.Amount)` (`L54`).
   - Giá trị giảm giá:
     ```text
     DiscountValue = (DiscountPercent > 0)
         ? Math.Round(SubTotal * DiscountPercent / 100, 2)
         : DiscountAmount
     ```
   - Tổng phải thu: `TotalAmount = Math.Max(0, SubTotal - DiscountValue)` (`L57`).
   - Đã thu: `PaidAmount = SUM(Payments.Amount)` (`L58`, bao gồm cả Payment âm của hoàn tiền).
   - Công nợ còn lại: `OutstandingAmount = Math.Max(0, TotalAmount - PaidAmount)` (`L59`).
   - **Khi áp dụng `PromoCode` (`CreateInvoiceHandler.cs:95-131`):**
     - `Scope = All`: `eligibleAmount = invoice.SubTotal`.
     - `Scope = SpecificServices`: `eligibleAmount = SUM(line.Amount)` của các dòng có `ServiceId` nằm trong `promo.ApplicableServiceIds`.
     - `Scope = SpecificCategories`: tra danh mục của các dịch vụ đang active, tính `eligibleAmount` trên các dòng thuộc `promo.ApplicableCategoryIds`.
     - `discount = Math.Min(eligibleAmount, promo.CalculateDiscount(eligibleAmount))` (làm tròn 0 chữ số thập phân `MidpointRounding.AwayFromZero`, `DiscountPromo.cs:256`). Từ chối nếu `discount <= 0` (`promo.no_discount`).
7. **Validation:**
   - Không có FluentValidation validator; kiểm tra trực tiếp trong handler & domain: `Lines.Count > 0`, `Description` không rỗng, `Quantity > 0`, `UnitPrice >= 0`, `DiscountAmount >= 0`, `0 <= DiscountPercent <= 100`, không kết hợp cả 2 loại giảm giá hoặc giảm giá thủ công + promo.
8. **Trạng thái trước / sau:** `Không tồn tại` → `InvoiceStatus.Unpaid`. *(Edge case: hóa đơn có `TotalAmount == 0` vẫn giữ trạng thái `Unpaid` mãi mãi vì `RegisterPayment` không nhận `Amount <= 0`.)*
9. **Nghiệp vụ liên quan bị ảnh hưởng:** Tăng `InvoicedRevenue` và `OutstandingDebt` trên Financial Dashboard & Financial Report; tăng `InvoicedAmount` trên Doctor Revenue (theo `line.DoctorId`, nếu null thì vào `UnattributedInvoiced`); tiêu hao 1 lượt `DiscountPromo.UsedCount`.

#### B.1.2. Thanh toán toàn bộ, một phần, nhiều lần & Theo dõi công nợ
- **Cơ chế:** Mỗi lần thu tiền thêm 1 bản ghi `Payment` vào mảng `Invoice._payments` (`Invoice.RegisterPayment`, `L110-127`). Hóa đơn hỗ trợ thanh toán nhiều lần với nhiều phương thức khác nhau (ví dụ: tiền mặt 60k + bảo hiểm 40k).
- **Cập nhật trạng thái (`Invoice.cs:124`):**
  - Nếu `OutstandingAmount <= 0.01m` → `InvoiceStatus.Paid`.
  - Ngược lại → `InvoiceStatus.PartiallyPaid`.
- **Theo dõi công nợ:** Công nợ được tính động bằng `OutstandingAmount = Math.Max(0, TotalAmount - PaidAmount)` cho các hóa đơn `Status != Cancelled`. Không lưu trường công nợ riêng dễ bị lệch.

#### B.1.3. Cập nhật hóa đơn
- **Logic hiện tại:** **KHÔNG có HTTP API endpoint nào để sửa nội dung hóa đơn (`PUT/PATCH /api/v1/invoices/{id}`)** sau khi phát hành!
- **Chi tiết domain vs API:**
  - Domain có sẵn `Invoice.AddLine(...)` (`L68-84`, chặn `Cancelled`/`Paid`) và `Invoice.SetDiscount(...)` (`L86-100`, chỉ chặn `Cancelled`, **không chặn `Paid`/`PartiallyPaid` và không tính lại `Status`**), nhưng hai method này chỉ được gọi lúc khởi tạo trong `CreateInvoiceHandler` và `PatientFinance`, không mở ra endpoint chỉnh sửa sau phát hành.
  - **Quy tắc nghiệp vụ kỳ vọng:** Hóa đơn đã phát hành không sửa trực tiếp dòng tiền mà phải hủy (nếu chưa thu đủ) hoặc điều chỉnh qua phiếu thu/hoàn tiền — `NEED BUSINESS CONFIRMATION` nếu phòng khám cần tính năng sửa hóa đơn `Unpaid`.

#### B.1.4. Hủy hóa đơn (`PATCH /api/v1/invoices/{id}/cancel`) & Hóa đơn đã có thanh toán
1. **Mục đích:** Vô hiệu hóa hóa đơn phát hành nhầm hoặc không còn hiệu lực thu.
2. **Điều kiện thực hiện:** Có quyền `invoices.create` (`InvoiceEndpoints.cs:163-175`), hóa đơn thuộc `ClinicId` hiện tại.
3. **Input / Output:** Route `{id}` → HTTP `204 NoContent` (hoặc `404`/`400`).
4. **Luồng xử lý (`CancelInvoiceHandler.cs:19-31`, `Invoice.Cancel`, `L197-207`):**
   - Trong transaction: đọc hóa đơn, kiểm tra `ClinicId`, gọi `invoice.Cancel()`, lưu `ReplaceAsync`.
5. **Entity & Field bị ảnh hưởng:** Chỉ đổi `Invoice.Status = InvoiceStatus.Cancelled` và `UpdatedAt`. **KHÔNG xóa `Invoice.Payments`, KHÔNG tự động hoàn tiền, KHÔNG hoàn trả `DiscountPromo.UsedCount`, KHÔNG ghi `AuditLog`, KHÔNG kiểm tra `InsuranceClaim` hay `BankTransferReceipt` liên kết.**
6. **Validation & Chuyển trạng thái:**
   - `Paid` → Từ chối (`invoice.paid`).
   - `Cancelled` → Từ chối (`invoice.cancelled`).
   - `Unpaid` → Chuyển `Cancelled`.
   - **`PartiallyPaid` (đã có thanh toán một phần, `PaidAmount > 0`) → ĐƯỢC PHÉP HỦY (`Invoice.cs:197-207`)!**
7. **Nghiệp vụ liên quan bị ảnh hưởng (Phân tách Sổ hóa đơn vs Sổ dòng tiền):**
   - **Sổ hóa đơn / Công nợ:** Hóa đơn `Cancelled` bị loại khỏi `InvoicedRevenue`, `InvoicesCount`, `OutstandingDebt`, `Debtors`, và `PatientFinance.Load` (cho phép các `TreatmentStep` liên quan quay lại trạng thái chưa xuất hóa đơn).
   - **Sổ dòng tiền (`CollectedRevenue`, `FinancialReport`, `DoctorRevenue`, `OperationsOverview`):** Các `Payment` và `Refund` thực tế trên hóa đơn `Cancelled` **VẪN ĐƯỢC GIỮ NGUYÊN** vì tiền mặt thực tế đã thu vào/chi ra; hủy hóa đơn và hoàn tiền là hai sự kiện nghiệp vụ độc lập.

---

### B.2. Payment & Refund (Thanh toán & Hoàn tiền)

**Source chính:** `Invoice.cs:110-195`, `RecordPaymentHandler.cs`, `RecordRefundService.cs`, `TransferReconciliation.cs`, `GetInvoiceVietQrHandler.cs`, `InvoiceEndpoints.cs:121-160`, `TransferReconciliationEndpoints.cs`.

#### B.2.1. Các con đường ghi nhận Thanh toán (Payment)
Hệ thống có **4 con đường** thêm `Payment` vào `Invoice._payments`:

| Con đường | Endpoint / Entry Point | Phương thức hỗ trợ | Idempotency / Chống trùng |
|---|---|---|---|
| **1. Thu trực tiếp trên hóa đơn** | `POST /api/v1/invoices/{id}/payments` (`RecordPaymentHandler.cs:32-57`) | `Cash`, `Card`, `Transfer`, `Insurance`, `Other` | **KHÔNG có** cho Cash/Card/Insurance/Other hoặc Transfer khi chưa cấu hình VietQR reconciliation. Nếu clinic đã bật VietQR reconciliation và `Method == "Transfer"`, ủy quyền sang `TransferReconciliation.RecordManualAsync` (chống trùng theo `Reference` toàn clinic). |
| **2. Thu qua Sổ tài chính bệnh nhân** | `POST /api/v1/invoices/patient/{patientId}/finance/receipts` (`PatientFinance.Collect`, `L349-427`) | `Cash`, `Card`, `Transfer` *(bị chặn nếu clinic bật VietQR reconciliation)*, `Insurance`, `Other` | **Có** qua `RequestId` (`Guid`) kiểm tra trên tất cả `Invoice.Payments` và `UnallocatedReceipts` trong transaction (`L378-380`). |
| **3. Webhook VietQR & Đối soát chuyển khoản** | `POST /api/v1/integrations/bank-transfers/{channel}` & `POST /api/v1/invoices/bank-transfers/{id}/resolve` (`TransferReconciliation.cs`) | `Transfer` | **Mạnh nhất:** HMAC-SHA256 + timestamp ±300s; `_id = SHA256(BankBin:AccountNumber:Reference)`; partial unique index `uq_bank_transfer_payment` trên `PaymentId`; xử lý `DuplicateIdentityException` bằng re-read idempotent. |
| **4. Thanh toán tự động từ Bảo hiểm** | `PATCH /api/v1/insurance-claims/{id}/status` (`Action = Paid`, `UpdateInsuranceClaimStatusHandler.cs:43-61`) | `Insurance` | Chỉ chuyển được từ `Approved -> Paid` 1 lần trong transaction. |

#### B.2.2. Ghi nhận thanh toán trực tiếp (`POST /api/v1/invoices/{id}/payments`)
1. **Mục đích:** Ghi nhận một khoản thu vào một hóa đơn cụ thể.
2. **Điều kiện:** Quyền `invoices.pay`, `ClinicId` hợp lệ, hóa đơn ở trạng thái `Unpaid` hoặc `PartiallyPaid`.
3. **Input / Output:** `{ amount, method, reference?, note? }` → HTTP `204 NoContent`.
4. **Quy tắc vượt số tiền cần thu (Overpayment):**
   - `Invoice.RegisterPayment` (`L118-120`) **chặn tuyệt đối** `payment.Amount > OutstandingAmount` (lỗi `invoice.overpayment` — HTTP 400).
   - **Ngoại lệ 1 (`PatientFinance.Collect`):** Nếu khách đưa nhiều hơn tổng các khoản phân bổ (`request.Amount > Items.Sum(Amount)`), phần dư được lưu vào collection riêng `UnallocatedReceipt` thay vì báo lỗi.
   - **Ngoại lệ 2 (`TransferReconciliation.ReceiveAsync`):** Nếu khách chuyển khoản VietQR vượt `OutstandingAmount` (hoặc vào hóa đơn đã `Paid`/`Cancelled`), `RegisterPayment` thất bại nhưng webhook **không mất giao dịch** — hệ thống lưu `BankTransferReceipt` ở trạng thái `NeedsReview` với `ReviewReason = result.Error.Code` (`invoice.overpayment`, `invoice.paid`, `invoice.cancelled`) để thu ngân xử lý thủ công (`TransferReconciliation.cs:210-218`).
   - **Ngoại lệ 3 (`InsuranceClaim` → `Paid`):** Nếu `claim.ApprovedAmount > invoice.OutstandingAmount`, hệ thống âm thầm cắt bằng `Math.Min(claim.ApprovedAmount, invoice.OutstandingAmount)` (`UpdateInsuranceClaimStatusHandler.cs:50`); nếu `OutstandingAmount == 0`, bỏ qua không tạo Payment.

#### B.2.3. Hoàn tiền (`POST /api/v1/invoices/{id}/payments/{paymentId}/refund`)
1. **Mục đích:** Ghi nhận hoàn trả toàn bộ hoặc một phần tiền cho một giao dịch thanh toán gốc (hỗ trợ hoàn nhiều lần trên cùng 1 payment và hoàn tiền cả khi hóa đơn đã `Cancelled`).
2. **Điều kiện:** Quyền `invoices.refund` (`InvoiceEndpoints.cs:152-160`), `user.UserId` và `user.ClinicId` hợp lệ.
3. **Input / Output (`RecordRefundRequest`, `RecordRefundService.cs:9-43`):**
   - Input: `{ requestId (Guid), amount, reason, reference? }`.
   - Output: HTTP `200 OK` `{ id: requestId }`.
4. **Luồng xử lý & Validation (`Invoice.RecordRefund`, `Invoice.cs:129-172`):**
   - Kiểm tra `requestId`, `paymentId`, `actorId` khác `Guid.Empty`; `amount > 0`; tối đa 2 chữ số thập phân; `reason` không rỗng (≤ 1000 ký tự); `reference` ≤ 150 ký tự (`invoice.invalid_refund`).
   - **Idempotency (`L139-145`):** Nếu `Invoice._payments` đã có `Id == requestId`:
     - Khớp toàn bộ `(RefundedPaymentId, Amount == -amount, Note == reason, Reference, RefundedBy)` → trả `Success(existing)` (HTTP 200, không ghi trùng, không ghi thêm audit log).
     - Khác tham số → trả `409 Conflict` (`invoice.refund_request_conflict`).
   - Tìm giao dịch gốc `Id == paymentId && !RefundedPaymentId.HasValue && Amount > 0` (`invoice.payment_not_found`).
   - **Ràng buộc phương thức (`L151-153`):** Chỉ cho phép hoàn tiền với `Cash`, `Card`, `Transfer`. **`Insurance` và `Other` KHÔNG ĐƯỢC HOÀN TIỀN** (`invoice.refund_method` → HTTP 400).
   - **Ràng buộc mã tham chiếu (`L155-160`):** Với `Card` và `Transfer`, bắt buộc nhập `reference` (`invoice.refund_reference_required`) và không được trùng `(Method, Reference)` (không phân biệt hoa thường) với các giao dịch hoàn tiền khác trên **cùng hóa đơn** (`invoice.refund_reference_conflict` → HTTP 409). *(Lưu ý: không kiểm tra trùng reference hoàn tiền xuyên hóa đơn.)*
   - **Giới hạn tổng tiền hoàn nhiều lần (`L162-164`):**
     ```text
     remaining = original.Amount + SUM(p.Amount WHERE p.RefundedPaymentId == paymentId)
     // Yêu cầu: amount <= remaining (nếu vượt -> 409 invoice.refund_exceeds_payment)
     ```
   - Thêm bản ghi âm vào `Invoice._payments`: `new Payment(-amount, originalMethod, recordedAt, reference, reason, refundId, paymentId, actorId)`.
   - Ghi audit log `"invoice.refund"` trong cùng MongoDB transaction (`RecordRefundService.cs:31-37`).
5. **Trạng thái hóa đơn sau hoàn tiền (`Invoice.cs:168-169`):**
   - Nếu hóa đơn đang `Cancelled` → **giữ nguyên `Cancelled`**.
   - Nếu hóa đơn không `Cancelled`: `PaidAmount <= 0` → `Unpaid`; ngược lại → `PartiallyPaid`.
6. **Nghiệp vụ liên quan bị ảnh hưởng:**
   - Khóa sửa/xóa phiếu thu liên quan trong `PatientFinance` (`LockedReason`: giao dịch đã liên quan hoàn tiền không thể `CorrectPayment`).
   - Giảm `CollectedRevenue` & `NetCashFlow` tại ngày hoàn tiền thực tế (`refund.PaidAt`), ngay cả khi giao dịch gốc thuộc kỳ trước.
   - Tăng `OutstandingAmount` (nếu hóa đơn không `Cancelled`).
   - Trừ doanh thu thực thu của bác sĩ theo thứ tự ngược (`reverse-order`) trong `DoctorRevenue` tại kỳ của `refund.PaidAt`.

---

### B.3. Receipt Allocation & Patient Finance (Phân bổ phiếu thu & Tiền chưa phân bổ)

**Source chính:** `src/DentalManagement.Application/Invoices/InvoiceAllocation.cs` (`L5-92`), `src/DentalManagement.Application/Invoices/PatientFinance.cs` (`L12-428`), `src/DentalManagement.Api/Endpoints/InvoiceEndpoints.cs:24-59`.

```mermaid
sequenceDiagram
    participant UI as "PatientReceiptForm (Frontend)"
    participant API as "InvoiceEndpoints"
    participant PF as "PatientFinance"
    participant DB as "MongoDB (invoices + unallocatedReceipts)"

    UI->>API: "POST /invoices/patient/{pid}/finance/receipts (RequestId, Amount, Items[], Image?)"
    API->>PF: "Collect(clinic, patient, actor, canIssue, request)"
    PF->>PF: "Validate fields, DoctorId, JPEG bytes, save image to IFileStorage"
    PF->>DB: "Begin MongoTransaction"
    PF->>DB: "Load non-cancelled Invoices, TreatmentPlans/Steps, UnallocatedReceipts"
    PF->>PF: "Check duplicate RequestId; build KH-* / DV-* invoices if needed"
    PF->>PF: "Validate every item <= charge.Balance & InvoiceAllocation.IsValid"
    PF->>DB: "AddAsync (new invoices) + ReplaceAsync (existing invoices)"
    alt "left = Amount - Sum(Items) > 0"
        PF->>DB: "SaveUnallocatedAsync (upsert unallocatedReceipts)"
    end
    PF->>DB: "Commit Transaction"
    PF-->>UI: "200 OK (ReceiptId)"
```

#### B.3.1. Cơ chế `InvoiceAllocation` (`InvoiceAllocation.cs:5-92`)
1. **Chia giảm giá cấp hóa đơn xuống từng dòng (`NetAmounts`, `L8-23`):**
   - Dùng kỹ thuật làm tròn tích lũy (cumulative proportional rounding):
     - Nếu tổng sau giảm và mọi dòng đều là số nguyên → làm tròn 0 chữ số thập phân; ngược lại → 2 chữ số.
     - Đảm bảo **bất biến**: `SUM(NetAmounts) == Math.Max(0, gross - discount)` (không bao giờ mất hoặc dư 1 đồng do làm tròn).
2. **Tái hiện lịch sử phân bổ (`Replay`, `L41-91`):**
   - Duyệt `invoice.Payments` đúng theo thứ tự thời gian thêm vào mảng:
     - **Payment dương có `Receipt.Allocations`:** cộng trực tiếp `alloc.Amount` vào `applied[alloc.LineIndex]`. *(Lưu ý: `InvoiceAllocation.Replay` L68 không kiểm tra biên `LineIndex`, trong khi `GetDoctorRevenueHandler` L268 kiểm tra chặt và fallback nếu sai.)*
     - **Payment dương cũ không có `Receipt.Allocations`:** phân bổ tự động kiểu FIFO từ dòng `0` → `N-1` (`Math.Min(left, net[i] - paid[i])`), gắn cờ `estimated = true` nếu hóa đơn có nhiều hơn 1 dòng.
     - **Refund (`Amount < 0`):** tìm mảng `remaining[]` của Payment gốc theo `RefundedPaymentId`, trừ dần theo **thứ tự ngược từ dòng cuối `N-1` về `0`** (`reverse-order`, `L52-63`).
   - Kiểm tra hợp lệ (`IsValid`, `L82-87`): tổng phân bổ bằng `payment.Amount` và mọi dòng thỏa `0 <= paid[i] <= net[i]`.

#### B.3.2. Thu tiền & Phân bổ (`POST /api/v1/invoices/patient/{patientId}/finance/receipts`)
1. **Mục đích:** Cho phép thu ngân lập 1 phiếu thu (`ReceiptId = RequestId`) để:
   - Phân bổ thanh toán qua **nhiều hóa đơn** và **nhiều dòng dịch vụ** trong cùng 1 lần thu;
   - Tự động phát hành hóa đơn `KH-{stepId}` từ các bước điều trị chưa lập hóa đơn (kèm giảm giá chia tỷ lệ từ `TreatmentPlan.DiscountAmount`);
   - Tự động phát hành hóa đơn `DV-{invoiceId}` từ danh mục dịch vụ (`key = "service:{serviceId}"`) — yêu cầu thêm quyền `invoices.create`;
   - Lưu phần tiền thừa hoặc toàn bộ phiếu thu chưa chọn dịch vụ vào `UnallocatedReceipt`.
2. **Điều kiện:** Quyền `patients.read` + `invoices.read` + `invoices.pay` (và `invoices.create` nếu phát sinh hóa đơn mới `KH-*`/`DV-*`). **Bị chặn** với `Method == "Transfer"` nếu phòng khám đang bật đối soát VietQR tự động (`invoice.reconcile`).
3. **Validation (`PatientFinance.Collect`, `L349-374`):**
   - `RequestId != Empty`; `Date` không vượt quá ngày hiện tại (theo UTC+7); `0 < Amount <= 200.000.000.000.000` (tối đa 2 số thập phân); tối đa 200 items; mỗi item `0 < Amount <= 1.000.000.000.000`, `Key` duy nhất; `SUM(Items.Amount) <= Amount`.
   - Mọi `DoctorId` trên item phải là bác sĩ đang hoạt động của phòng khám.
   - Ảnh đính kèm (nếu có): base64 ≤ 2,8 triệu ký tự, đúng header/footer JPEG (`FF D8 FF ... FF D9`).
4. **Entity & Field bị ảnh hưởng:**
   - Tạo mới `Invoice` (`KH-*` / `DV-*`) hoặc cập nhật `Invoice.Payments` hiện có (mỗi `Invoice` nhận 1 `Payment` dùng chung `ReceiptDetail.ReceiptId = RequestId`).
   - Nếu `left = Amount - SUM(Items) > 0`: upsert `UnallocatedReceipt(Id: RequestId, ClinicId, PatientId, Revision: NewGuid(), Payment)` vào `"unallocatedReceipts"`.
   - **Lưu ý:** `Collect` hiện **không ghi `AuditLog`** (khác với `ChangeReceipt`).

#### B.3.3. Cập nhật, Phân bổ lại, Hủy phân bổ & Xóa phiếu thu (`PUT` / `DELETE .../receipts/{receiptId}?version=...`)
1. **Mục đích (`PatientFinance.ChangeReceipt`, `L172-303`):**
   - **Sửa / Phân bổ lại (`PUT`, `edit != null`):** Điều chỉnh ngày, số tiền, phương thức, ghi chú, ảnh; phân bổ khoản `UnallocatedReceipt` vào hóa đơn/bước điều trị; thay đổi phân bổ giữa các dòng; hoặc bỏ phân bổ (`edit.Unallocate = true`) để chuyển toàn bộ số tiền về `UnallocatedReceipt`.
   - **Xóa phiếu thu (`DELETE`, `edit == null`):** Gỡ toàn bộ `Payment` có `ReceiptId == receiptId` khỏi các hóa đơn liên quan (qua `Invoice.CorrectPayment(paymentId, null)`) và xóa `UnallocatedReceipt` nếu có.
2. **Điều kiện & Khóa bảo vệ:**
   - Yêu cầu quyền `patients.read` + `invoices.read` + `invoices.pay` + **`invoices.refund`** (`InvoiceEndpoints.cs:39-53`).
   - **Optimistic Concurrency (`Version`, `L149-154,202`):** So khớp `version` (SHA-256 của `{Invoice.Id, Invoice.UpdatedAt, Payment}` + `UnallocatedReceipt.Revision`). Nếu có bất kỳ thay đổi đồng thời nào hoặc có hóa đơn liên quan đã `Cancelled` → HTTP `409 Conflict` (`invoice.stale`).
   - **LockedReason (`L156-170`):** Khóa không cho sửa/xóa (`409 invoice.locked`) nếu:
     - Phiếu thu là `Transfer` trên phòng khám đã bật VietQR reconciliation;
     - Hoặc giao dịch là hoàn tiền (`Amount <= 0` / `RefundedPaymentId != null`);
     - Hoặc giao dịch gốc đã có bất kỳ bản ghi hoàn tiền nào trỏ tới.
3. **Tác động phụ & Điểm cần lưu ý:**
   - Ghi audit log `"receipt.update"` hoặc `"receipt.delete"` trong transaction.
   - Khi xóa phiếu thu đã từng tự sinh hóa đơn `KH-*` hoặc `DV-*`, **hóa đơn đó KHÔNG bị xóa hay hủy** — nó chuyển về `Status = Unpaid` (vẫn nằm trong công nợ).
   - Ảnh cũ trên `IFileStorage` **không bị xóa** khi thay ảnh mới hoặc `RemoveImage = true` (rò rỉ file rác).

---

### B.4. Expense (Quản lý chi phí)

**Source chính:** `src/DentalManagement.Domain/Financial/Expense.cs`, `ExpenseCategory.cs`, `src/DentalManagement.Application/Expenses/*`, `src/DentalManagement.Infrastructure/Persistence/Repositories/MongoExpenseRepository.cs`, `src/DentalManagement.Api/Endpoints/ExpenseEndpoints.cs`.

1. **Mục đích nghiệp vụ:** Ghi nhận, chỉnh sửa và hủy (xóa mềm) các khoản chi vận hành của phòng khám theo 10 danh mục cố định (`Supplies`, `Utilities`, `Rent`, `Salaries`, `Marketing`, `Equipment`, `Maintenance`, `Insurance`, `ProfessionalFees`, `Other`) để tính `TotalExpenses` và `NetCashFlow` trên Financial Dashboard.
2. **Điều kiện thực hiện:** `.RequireClinic()` + quyền tương ứng:
   - `POST /api/v1/expenses` → `expenses.create` (`ExpenseEndpoints.cs:24-45`)
   - `GET /api/v1/expenses?from=&to=&category=` → `expenses.read` (`L48-64`)
   - `PUT /api/v1/expenses/{id}` → `expenses.update` (`L67-89`)
   - `DELETE /api/v1/expenses/{id}` → `expenses.delete` (`L92-104`)
   - *(Lưu ý: `POST` trả header `Location: /api/v1/expenses/{id}`, nhưng **chưa có endpoint `GET /api/v1/expenses/{id}`**; `ExpenseDto` hiện không được dùng.)*
3. **Luồng xử lý & Validation:**
   - **Tạo:** `CreateExpenseHandler` gọi `new Expense(...)` (`Status = Active`), `AddAsync` trực tiếp (không transaction, không audit log). Domain ctor ném `ArgumentException` nếu `clinicId == Guid.Empty` hoặc `amount <= 0`.
   - **Cập nhật:** `UpdateExpenseHandler` kiểm tra tồn tại (`404`) và `expense.ClinicId == command.ClinicId` (`403 expense.forbidden`), gọi `expense.UpdateDetails(...)` (chặn nếu `Status == Cancelled` → `422`, chặn `amount <= 0` → `422`), lưu `ReplaceAsync`.
   - **Hủy (Soft Delete):** `CancelExpenseHandler` kiểm tra tồn tại (`404`) và `ClinicId` (`403`), gọi `expense.Cancel()` (chặn nếu đã `Cancelled` → `422`), đổi `Status = Cancelled`, lưu `ReplaceAsync`. Không có hard-delete.
   - **LỖI VALIDATION ĐÁNG CHÚ Ý:** `CreateExpenseValidator`, `UpdateExpenseValidator`, `CancelExpenseValidator` có tồn tại trong `Application/Expenses/` và được đăng ký DI, nhưng **KHÔNG bao giờ được gọi** trong `ExpenseEndpoints.cs` hay các handler! Hệ quả: `CreateExpense` với `Amount <= 0` ném `ArgumentException` (HTTP 500) thay vì 400; `ExpenseDate == default`, `Description > 500` ký tự, `Reference > 100` ký tự và giá trị enum ngoài phạm vi không bị chặn.
4. **Trạng thái & Ảnh hưởng báo cáo:**
   - `Active` ↔ (sửa) → `Active` → (xóa mềm) → `Cancelled` (không thể khôi phục hoặc sửa sau khi `Cancelled`).
   - `GET /api/v1/expenses` trả về **cả `Active` và `Cancelled`** (không có filter status).
   - Chỉ `GetFinancialDashboardHandler` đọc `Expenses` và **chỉ cộng `Status == ExpenseStatus.Active`** trong kỳ `ExpenseDate in [from, to]`.
   - **Frontend:** Chưa có giao diện quản lý chi phí (chỉ hiển thị tổng chi & biểu đồ tròn trong `/reports/financial`).

---

### B.5. Treatment & Doctor Revenue (Điều trị & Doanh thu bác sĩ)

**Source chính:** `src/DentalManagement.Domain/Treatments/TreatmentPlan.cs`, `TreatmentStep.cs`, `src/DentalManagement.Application/Treatments/*`, `src/DentalManagement.Application/Patients/TreatmentProgressService.cs`, `src/DentalManagement.Application/Reports/DoctorRevenue/GetDoctorRevenueHandler.cs`.

#### B.5.1. `TreatmentPlan`, `TreatmentStep` và `TreatmentProgress`
- **`TreatmentPlan`:**
  - Trạng thái: `InProgress` (mặc định), `Completed`, `Paused`, `Cancelled` — chuyển trạng thái tự do qua `ChangeStatus` (`TreatmentPlan.cs:127-131`), không cascade xuống `TreatmentStep` và không kiểm tra hóa đơn.
  - Phân biệt 3 trường chi phí:
    - `EstimatedCost`: ước tính thủ công ban đầu — **không tự cập nhật theo bước điều trị và KHÔNG dùng trong bất kỳ báo cáo tài chính nào**.
    - `TotalOriginalCost = SUM(steps.Cost)`: tự đồng bộ qua `TreatmentFinancialCalculator.SyncPlanFinancialsAsync` mỗi khi thêm/sửa/xóa bước hoặc áp/gỡ khuyến mãi.
    - `FinalAmount = Math.Max(0, TotalOriginalCost - DiscountAmount)`: số tiền dự kiến sau giảm giá.
- **`TreatmentStep`:**
  - Trạng thái: `NotStarted (0)`, `InProgress (1)`, `Completed (2)` (`TreatmentStepStatus.cs:6-11`).
  - `ChangeStatus` (`TreatmentStep.cs:97-119`):
    - Sang `Completed`: gán `StartedAt ??= UtcNow`, `CompletedAt = UtcNow`.
    - Sang `NotStarted`: xóa `StartedAt = null`, `CompletedAt = null`.
    - **Lỗi nhỏ:** Chuyển ngược `Completed -> InProgress` **không xóa `CompletedAt`** (tuy không vào báo cáo do lọc `Status == Completed`, nhưng dữ liệu `CompletedAt` bị cũ/sai lệch).
  - **Không có trường `InvoiceId` trên `TreatmentStep` hay `TreatmentPlan`.** Liên kết chỉ theo một chiều từ `InvoiceLine.TreatmentStepId -> TreatmentStep.Id`, được tạo tự động bởi `PatientFinance.Load` (`KH-*`).
- **`TreatmentProgress` (`TreatmentProgressService.cs`):** Là nhật ký diễn tiến lâm sàng (`CurrentTreatment`, `NextTreatment`, ảnh X-ray/trong miệng), **không có trường chi phí và không liên kết với bất kỳ báo cáo tài chính nào**.

#### B.5.2. Hủy / Xóa điều trị & Điều trị chưa xuất hóa đơn
- **Hủy `TreatmentPlan` (`Status = Cancelled`):**
  - `PatientFinance.Load` (`L45`) bỏ qua kế hoạch `Cancelled` nên các bước chưa lập hóa đơn sẽ không xuất hiện trên màn hình thu tiền.
  - Hóa đơn đã lập trước đó **không** tự hủy.
  - **ĐIỂM LỆCH:** Các `TreatmentStep` đã `Completed` thuộc kế hoạch `Cancelled` **vẫn có `Status == Completed`**, nên **VẪN ĐƯỢC TÍNH** vào `CompletedTreatmentValue` và `TreatmentCount` trong `GetDoctorRevenueHandler` (`L125-140`) và `MongoClinicDashboard` (`L20-22`)!
- **Xóa `TreatmentPlan` (`DELETE /api/v1/patients/{pid}/treatment-plans/{planId}`):** Xóa cứng cả plan và mọi step trong transaction (`DeleteWithStepsAsync`), **không kiểm tra đã xuất hóa đơn hay chưa** → có thể làm mồ côi `InvoiceLine.TreatmentStepId` và mất chuỗi fallback `DoctorId` nếu dòng hóa đơn chưa lưu `DoctorId`.
- **Điều trị đã hoàn thành nhưng chưa xuất hóa đơn:** Được tính vào `CompletedTreatmentValue` & `TreatmentCount` (theo `CompletedAt`), nhưng **KHÔNG** nằm trong `InvoicedAmount`, `CollectedAmount`, `OutstandingDebt` hay `FinancialDashboard`.

#### B.5.3. Quy tắc ghi nhận Doanh thu Bác sĩ (`GetDoctorRevenueHandler.cs:115-404`)
> **Nguyên tắc nghiệp vụ bắt buộc:** Doanh thu bác sĩ trong Phase 3 gồm **3 thước đo tách biệt** (*Giá trị điều trị hoàn thành* ≠ *Giá trị hóa đơn* ≠ *Tiền thực thu*). Hệ thống **KHÔNG tính lương hay hoa hồng bác sĩ (Doctor Commission)** (`NEED BUSINESS CONFIRMATION` cho giai đoạn sau).

1. **Chuỗi xác định bác sĩ hợp lệ (`ResolveValidDoctor`, `L115-122`):**
   - Mọi `DoctorId` ứng viên đều được kiểm tra có nằm trong tập bác sĩ của phòng khám (`_doctors.GetByClinicAsync(clinicId)` — gồm bác sĩ thuộc `clinicId`, bác sĩ `ClinicId == null`, và bác sĩ có lịch trực active tại `clinicId`, `MongoDoctorRepository.cs:42-51`).
   - Nếu `candidateId == null` → đưa vào **`Unattributed`** (không tăng cảnh báo).
   - Nếu `candidateId != null` nhưng không thuộc phòng khám → tăng `DataIntegrityWarningsCount++` và đưa vào **`Unattributed`**.
2. **Thứ tự fallback cho từng chỉ số:**
   - **Completed Treatment Value & Treatment Count (`L125-140`):** `step.DoctorId ?? plan?.DoctorId` → tính theo `step.Cost` (giá gốc chưa trừ giảm giá kế hoạch) và `step.CompletedAt in [from, to]`. Không phụ thuộc trạng thái hóa đơn.
   - **Invoiced Amount (`L143-164`):** Chỉ tính hóa đơn `Status != Cancelled` và `IssuedAt in [from, to]`. Tiền dòng là `netLines[i]` sau khi chia đều giảm giá bằng `InvoiceAllocation.NetAmounts`. Bác sĩ theo thứ tự: `line.DoctorId ?? step?.DoctorId ?? plan?.DoctorId`.
   - **Collected Amount & Refund Amount (`L167-334`):** Duyệt **TẤT CẢ hóa đơn (bao gồm cả `Cancelled`)**, replay `inv.Payments` từ giao dịch đầu tiên theo thứ tự ghi nhận:
     - **Payment dương (`Amount >= 0`) có `Receipt.Allocations` hợp lệ** (`0 <= LineIndex < Lines.Count`, `Amount > 0`, `LineIndex` không trùng, `SUM(Allocations) <= Payment.Amount`):
       - Bác sĩ của từng dòng allocation: `alloc.DoctorId ?? lineDoctors[alloc.LineIndex]`.
       - **Under-allocation (`SUM(Allocations) < Payment.Amount`):** Giữ nguyên các allocation hợp lệ; phần dư `Payment.Amount - SUM(Allocations)` đưa vào **`UnattributedCollected`**.
     - **Payment dương có `Receipt.Allocations` KHÔNG hợp lệ / Over-allocation (`SUM > Payment.Amount`, `LineIndex` sai, `Amount <= 0`, trùng `LineIndex`):**
       - Tăng `DataIntegrityWarningsCount++`, **hủy bỏ toàn bộ `Receipt.Allocations` lỗi (tuyệt đối không tự chia tỷ lệ/normalize)**, fallback sang phân bổ tuần tự (`ApplySequentialFallback`, `L384-404`) theo số dư chưa thu `netLines[i] - cumulativeLinePaid[i]` của từng `InvoiceLine`; phần dư vượt tổng công nợ dòng (nếu có) đưa vào **`UnattributedCollected`**.
     - **Payment dương không có `Receipt.Allocations` (thu trực tiếp hoặc dữ liệu cũ):** Dùng `ApplySequentialFallback`.
     - **Refund (`Amount < 0`, `L188-259`):**
       - Truy ngược theo `RefundedPaymentId` về số tiền còn lại trên từng dòng của Payment gốc (`paymentLineRemaining[origId]`), trừ theo **thứ tự ngược từ dòng cuối về dòng 0 (`reverse-order`)** — thống nhất với `InvoiceAllocation.Replay`.
       - Sau khi trừ hết các dòng hóa đơn, nếu vẫn còn `refundLeft > 0`, trừ tiếp vào `paymentUnattributedRemaining[origId]`.
       - Nếu không tìm thấy Payment gốc hoặc `refundLeft` vẫn vượt quá số tiền gốc → tăng `DataIntegrityWarningsCount++` và đưa phần dư vào `UnattributedCollected -= refundLeft`, `UnattributedRefunded += refundLeft`.
       - Chỉ ghi nhận vào kết quả kỳ báo cáo khi **`refund.PaidAt in [from, to]`** (cộng `+take` vào `RefundAmount`, trừ `-take` khỏi `CollectedAmount` của bác sĩ nhận payment gốc).

---

### B.6. Các phân hệ tài chính bổ trợ (Cashier Shift, Insurance Claim, Discount Promo)

#### B.6.1. Cashier Shift (Ca thu ngân)
- **Source:** `CashierShift.cs`, `Application/Billing/Shifts/*`, `CashierShiftEndpoints.cs`.
- **Trạng thái:** `Open` → `Closed` (chỉ 1 chiều).
- **Nghiệp vụ:** Thu ngân mở ca (`POST /api/v1/cashier-shifts/open`, số ca `CA-YYYYMMDD-NNN`, nhập `OpeningCash`), xem ca hiện tại (`GET /current`), và đóng ca (`POST /{id}/close`, nhập `ActualCash`, `ActualTransfer`, `ActualCard`, `Notes`).
- **Công thức chênh lệch tiền mặt (`CashierShift.cs:66-68`):**
  ```text
  ExpectedTotalCash = OpeningCash + SystemCashAmount
  CashDifference    = ActualCashAmount - (OpeningCash + SystemCashAmount)
  SystemTotalAmount = SystemCashAmount + SystemTransferAmount + SystemCardAmount + SystemInsuranceAmount
  ```
- **Hạn chế / Lỗi hiện tại:**
  1. `GetCurrentCashierShiftHandler` (`L28-55`) và `CloseCashierShiftHandler` (`L34-61`) cộng **toàn bộ `Invoice.Payments` của cả phòng khám** trong `[StartedAt, now]` mà **KHÔNG lọc theo `CashierId`** (2 thu ngân trực cùng giờ sẽ tính trùng toàn bộ doanh thu phòng khám).
  2. Bỏ sót phương thức `"Other"` và bỏ sót `UnallocatedReceipt`.
  3. Đọc `GetActiveShiftAsync` / `GetForFinancialReportAsync` ngoài transaction (lỗi race condition khi mở/đóng ca đồng thời) và chưa kiểm tra người đóng ca phải là chủ ca.
  4. `CashierShiftView.tsx` ở Frontend hiện bị orphaned (không có route).

#### B.6.2. Insurance Claim (Hồ sơ bồi thường bảo hiểm)
- **Source:** `InsuranceClaim.cs`, `Application/Insurance/*`, `InsuranceClaimEndpoints.cs`.
- **Loại bảo hiểm:** `SocialHealth` (BHYT), `Private` (BH tư nhân).
- **Trạng thái:** `Processing` → `Approved` → `Paid`, hoặc `Processing` → `Rejected`.
- **Quy tắc tự động hạch toán khi `Paid` (`UpdateInsuranceClaimStatusHandler.cs:43-61`):**
  - Trong cùng MongoDB transaction: cập nhật `claim.Status = Paid`; nếu có `InvoiceId` và `ApprovedAmount > 0` và `invoice.OutstandingAmount > 0`, tự động gọi `invoice.RegisterPayment(Math.Min(claim.ApprovedAmount, invoice.OutstandingAmount), "Insurance", ...)`.
  - Thanh toán `"Insurance"` sinh ra **không thể hoàn tiền** qua `RecordRefund` (`Invoice.cs:151-153`).
  - Nếu hóa đơn liên kết đã `Paid` (`OutstandingAmount == 0`), hệ thống âm thầm bỏ qua không tạo thanh toán hay khoản dư trả lại bệnh nhân; nếu hóa đơn đã `Cancelled`, `RegisterPayment` thất bại khiến toàn bộ thao tác chuyển `Paid` thất bại.
  - `InsuranceClaimListView.tsx` ở Frontend hiện bị orphaned (không có route).

#### B.6.3. Discount Promotion (Mã khuyến mãi)
- **Source:** `DiscountPromo.cs`, `Application/Promotions/*`, `ApplyPromotionToTreatmentPlanHandler.cs`, `PromotionEndpoints.cs`.
- **Phạm vi dữ liệu:** **Toàn hệ thống (Global — không có `ClinicId`)**.
- **Loại & Phạm vi áp dụng:** `Percentage` (tối đa 100%, có thể giới hạn `MaxDiscountAmount`) hoặc `FixedAmount`; phạm vi `All`, `SpecificServices`, `SpecificCategories`.
- **Bất nhất lớn giữa 2 luồng áp dụng:**
  - Trên `CreateInvoiceHandler` (`L95-131`): tính chiết khấu đúng trên **`eligibleAmount`** (tổng các dòng khớp dịch vụ/danh mục) và tăng `UsedCount + 1`.
  - Trên `POST /api/v1/promotions/validate` (`ValidateDiscountPromoQueryHandler.cs:73`) và `ApplyPromotionToTreatmentPlanHandler` (`L47-50`): tính chiết khấu trên **toàn bộ `OrderAmount`** kể cả khi `Scope = SpecificServices`, không truyền `CategoryIds` (khiến `SpecificCategories` luôn lỗi trên TreatmentPlan), và **không bao giờ gọi `RecordUsage()`**!

---

## C. Financial Dashboard & Hệ thống báo cáo tài chính

### C.1. Phân biệt các khái niệm chỉ số tài chính

Trong hệ thống này, **5 khái niệm tài chính hoàn toàn khác nhau và không được gộp chung**:

| Khái niệm | Bản chất kế toán / vận hành | Mốc thời gian lọc kỳ | Hóa đơn `Cancelled` | Hoàn tiền (`Refund`) | `UnallocatedReceipt` |
|---|---|---|---|---|---|
| **Giá trị điều trị hoàn thành (`CompletedTreatmentValue`)** | Sản lượng lâm sàng đã thực hiện (`TreatmentStep.Cost` gốc, chưa trừ giảm giá kế hoạch) | `TreatmentStep.CompletedAt` | **Độc lập** (không phụ thuộc hóa đơn) | Không liên quan | Không liên quan |
| **Doanh thu hóa đơn (`InvoicedRevenue` / `InvoicedAmount`)** | Tổng giá trị ròng hóa đơn hợp lệ phát hành trong kỳ (`Invoice.TotalAmount`) | `Invoice.IssuedAt` | **LOẠI TRỪ** | Không làm giảm `InvoicedRevenue` | Không liên quan |
| **Doanh thu thực thu (`CollectedRevenue` / `CollectedAmount`)** | Tiền thực tế vào/ra quỹ trong kỳ (tổng thuần `Payment.Amount`, gồm cả Refund âm) | `Payment.PaidAt` | **BAO GỒM** (giữ lịch sử dòng tiền thật) | **TRỪ VÀO KỲ CỦA REFUND** (`Amount < 0`) | **LOẠI TRỪ** (chưa tính ở Phase 2 & 3) |
| **Tiền hoàn trả (`TotalRefunded` / `RefundAmount`)** | Tổng độ lớn tiền đã hoàn trả khách trong kỳ (`-SUM(Refund.Amount) >= 0`) | `Refund.PaidAt` | **BAO GỒM** | Chính là các bản ghi `RefundedPaymentId != null` | Không liên quan |
| **Dòng tiền ròng (`NetCashFlow`)** | Chênh lệch tiền thực thu trừ chi phí vận hành trong kỳ (`CollectedRevenue - TotalExpenses`) | `PaidAt` & `ExpenseDate` | Theo `CollectedRevenue` | Đã trừ qua `CollectedRevenue` | Loại trừ |
| **Công nợ hiện tại (`OutstandingDebt`)** | Số tiền khách còn nợ **tại thời điểm hiện tại** (`SUM(Invoice.OutstandingAmount)`) | **Snapshot toàn thời gian** *(trừ `ClinicDashboard` lọc theo kỳ `IssuedAt`)* | **LOẠI TRỪ** | Refund làm tăng lại `OutstandingAmount` nếu hóa đơn chưa hủy | Không bù trừ công nợ cho đến khi phân bổ |

---

### C.2. Financial Dashboard (Phase 2 — `GET /api/v1/reports/financial-dashboard`)

**Source:** `GetFinancialDashboardHandler.cs:13-294`, `FinancialDashboardValidator.cs:5-38`, `FinancialDashboardDto.cs:3-42`, `ReportEndpoints.cs:40-59`, Frontend: `FinancialReportView.tsx`, `FinancialDashboardCharts.tsx`.

- **Quyền & Cô lập:** `.RequireClinic()` + `reports.view`; `ClinicId = user.ClinicId!.Value`.
- **Nguồn dữ liệu:**
  1. `MongoInvoiceRepository.GetForFinancialReportAsync(clinicId, prevFrom, to)` (`MongoInvoiceRepository.cs:90-130`): lấy mọi hóa đơn của clinic có `IssuedAt in [prevFrom, to]` **HOẶC** có `Payment.PaidAt in [prevFrom, to]` **HOẶC** `Status in ["Unpaid", "PartiallyPaid"]`.
  2. `MongoExpenseRepository.GetByClinicAsync(clinicId, prevFrom, to, category: null)` (`MongoExpenseRepository.cs:28-48`): lọc in-memory chỉ giữ `Status == ExpenseStatus.Active` (`GetFinancialDashboardHandler.cs:59-61`).
- **Bộ lọc thời gian & Timezone (`ResolveDateRange`, `L199-231`):**
  - Múi giờ chuẩn phòng khám: `AppointmentSchedule.ClinicOffset = +07:00` (`AppointmentSchedule.cs:8`).
  - Presets tính theo ngày địa phương (`_clock.UtcNow.ToOffset(+07:00)`):
    - `today`: `[Hôm nay 00:00+07, Hôm nay 23:59:59.9999999+07]`
    - `last7days`: `[Hôm nay - 6 ngày 00:00+07, Hôm nay 23:59:59.9999999+07]` (7 ngày lịch)
    - `thisMonth` *(mặc định)*: `[Ngày 1 tháng này 00:00+07, Hôm nay 23:59:59.9999999+07]`
    - `lastMonth`: `[Ngày 1 tháng trước 00:00+07, Ngày cuối tháng trước 23:59:59.9999999+07]`
    - `thisYear`: `[01/01 năm nay 00:00+07, Hôm nay 23:59:59.9999999+07]`
    - `custom`: bắt buộc có `From` & `To` (`DateTimeOffset`), `From <= To`, khoảng thời gian `<= 1826` ngày (~5 năm, `FinancialDashboardValidator.cs:24-36`); chuyển `.ToUniversalTime()`. *(Lưu ý: `FinancialReportView.tsx:96-97` gửi ISO UTC đã gắn sẵn `T00:00:00.000+07:00` và `T23:59:59.999+07:00`.)*
- **Chi tiết từng chỉ số:**
  1. **`InvoicedRevenue`** (`L112-119`):
     - Công thức: `SUM(i.TotalAmount)` với `i.IssuedAt in [from, to]` và `i.Status != Cancelled`.
     - Đếm kèm: `InvoicesCount`, `PaidInFullCount`, `PartiallyPaidCount`, `UnpaidCount` (theo trạng thái *hiện tại* của các hóa đơn phát hành trong kỳ).
  2. **`CollectedRevenue`** (`L71-109`):
     - Công thức: `SUM(p.Amount)` với `p.PaidAt in [from, to]` trên **toàn bộ `allInvoices` (kể cả `Cancelled`)**. Không cộng trùng `Invoice.PaidAmount`.
     - `TotalTransactionsCount = Transactions.Count` (mỗi payment dương và mỗi refund âm đều tính là 1 giao dịch).
  3. **`TotalExpenses`** (`L122-130`) & **`ExpenseBreakdown`** (`L158-167`):
     - Công thức: `SUM(e.Amount)` với `e.Status == Active` và `e.ExpenseDate in [from, to]`.
     - Cơ cấu theo danh mục: gom nhóm theo `e.Category.ToString()`, `Percentage = totalExpenses > 0 ? Math.Round(amount / totalExpenses * 100, 1) : 0`, sắp xếp giảm dần theo `Amount`.
  4. **`NetCashFlow`** (`L133`):
     - Công thức: `CollectedRevenue - TotalExpenses` (có thể âm khi chi phí hoặc hoàn tiền vượt thực thu).
  5. **`OutstandingDebt` & `Debtors`** (`L137-155`):
     - Công thức: `SUM(i.OutstandingAmount)` trên toàn bộ hóa đơn của clinic có `i.Status != Cancelled && i.OutstandingAmount > 0` (**snapshot công nợ toàn thời gian, KHÔNG cắt theo kỳ `[from, to]`**), gom theo `PatientId`, sắp xếp giảm dần theo `TotalDebt`.
  6. **So sánh với kỳ trước (`L49-51, 233-239`):**
     - Kỳ trước có độ dài bằng đúng kỳ hiện tại: `duration = to - from`; `prevTo = from.AddTicks(-1)`; `prevFrom = prevTo - duration`.
     - Công thức `ComputeChangePercent(current, previous)`:
       ```text
       Nếu previous == 0:
           current == 0 ? 0m : null   (tránh chia cho 0; UI hiển thị "Kỳ trước: —")
       Nếu previous != 0:
           Math.Round((current - previous) / Math.Abs(previous) * 100m, 1)
       ```
       *(Chia cho `Math.Abs(previous)` đảm bảo dấu biến động vẫn đúng ý nghĩa khi kỳ trước âm, ví dụ `NetCashFlow` tăng từ `-1.000.000` lên `+500.000` cho `+150%`.)*
     - Áp dụng cho: `CollectedRevenueChangePercent`, `TotalExpensesChangePercent`, `NetCashFlowChangePercent`.
  7. **Biểu đồ theo thời gian (`BuildChartData`, `L241-293`):**
     - Chuyển `PaidAt` và `ExpenseDate` sang `ClinicOffset (+07:00)`.
     - Nếu số ngày địa phương `totalDays > 62` → gom theo tháng (`"yyyy-MM"`); ngược lại → gom theo ngày (`"yyyy-MM-dd"`). Tự động điền `0` cho các mốc thời gian không có giao dịch. Mỗi điểm có `Revenue`, `Expenses`, `NetCashFlow = Revenue - Expenses`.

---

### C.3. Financial Report / Sổ quỹ chi tiết (`GET /api/v1/reports/financial`)

**Source:** `GetFinancialReportHandler.cs:8-173`, `FinancialReportDto.cs:3-66`, `ReportEndpoints.cs:19-37`.

- **Mục đích:** Cung cấp sổ quỹ thu tiền chi tiết phân theo 5 phương thức (`Cash`, `Transfer`, `Card`, `Insurance`, `Other`), danh sách hóa đơn phát hành trong kỳ, và danh sách bệnh nhân còn nợ (dùng song song với Financial Dashboard trên trang `/reports/financial`).
- **Điểm khác biệt kỹ thuật quan trọng cần lưu ý:**
  - Nếu bỏ trống `from`/`to`, handler tự lấy mặc định theo **UTC midnight (`TimeSpan.Zero`) bằng `DateTimeOffset.UtcNow`** (`L23-28`, không dùng `IClock` và không dùng `+07:00`!) → từ `00:00–06:59` giờ Việt Nam sẽ lệch 1 ngày so với `financial-dashboard?preset=today`.
  - Hỗ trợ lọc thêm `patientId` (in-memory). Không có chi phí (`Expenses`) và không có `UnallocatedReceipt`.
  - `TotalRefunded` (`FinancialReportDto.cs:29-30`) = `-Transactions.Where(t => t.RefundedPaymentId.HasValue).Sum(t => t.Amount)`.
  - `TotalCollected` = tổng thuần cả 5 phương thức (đã trừ hoàn tiền).
  - **Lỗi hiển thị Frontend (`FinancialReportView.tsx:379-411, 496, 569, 578`):** Thiếu chip lọc/chú thích cho `"Other"` và gán nhầm nhãn `"🏥 Bảo hiểm"` cho giao dịch `"Other"` trong bảng sổ quỹ.

---

### C.4. Doctor Revenue Statistics (Phase 3 — `GET /api/v1/reports/doctor-revenue`)

**Source:** `GetDoctorRevenueHandler.cs:14-497`, `DoctorRevenueValidator.cs:5-33`, `DoctorRevenueDto.cs:3-39`, `ReportEndpoints.cs:62-107`, Frontend: `DoctorRevenueView.tsx`.

- **Quyền & Cô lập:** `.RequireClinic()` + `reports.view`; `ClinicId = user.ClinicId!.Value`.
- **Xử lý thời gian (`ReportEndpoints.cs:78-94`, `GetDoctorRevenueHandler.cs:406-444`):**
  - Presets giống Financial Dashboard (dùng `ClinicOffset +07:00`).
  - `custom`: nhận trực tiếp chuỗi `yyyy-MM-dd` (`DateOnly`) từ `DoctorRevenueView.tsx:104` rồi backend tự mở rộng thành cả ngày theo `ClinicOffset (+07:00)` (không hardcode `+07:00` ở frontend); vẫn tương thích ngược nếu client gửi ISO `DateTimeOffset`. Giới hạn tối đa 1826 ngày.
- **Công thức tổng hợp & Đối soát với Phase 2 (khi `doctorId == null`):**
  ```text
  Summary.TotalCompletedTreatments = SUM(Doctors.TreatmentCount) + Summary.UnattributedTreatmentCount
  Summary.TotalCompletedValue      = SUM(Doctors.CompletedTreatmentValue) + Summary.UnattributedCompletedValue

  Summary.TotalInvoiced            = SUM(Doctors.InvoicedAmount) + Summary.UnattributedInvoiced
                                  == FinancialDashboard.InvoicedRevenue   (cùng Clinic, cùng [from, to])

  Summary.TotalCollected           = SUM(Doctors.CollectedAmount) + Summary.UnattributedCollected
                                  == FinancialDashboard.CollectedRevenue  (cùng Clinic, cùng [from, to])

  Summary.TotalRefunded            = SUM(Doctors.RefundAmount) + Summary.UnattributedRefunded
                                  == FinancialReport.TotalRefunded        (cùng Clinic, cùng [from, to])
  ```
- **Hành vi khi lọc 1 bác sĩ (`?doctorId=...`):** `Doctors` chỉ còn 1 dòng của bác sĩ đó, `Summary.Unattributed*` đặt về `0`, `Summary.Total*` bằng số của bác sĩ đó, `ChartData` chỉ tính các sự kiện của bác sĩ đó — **riêng `DataIntegrityWarningsCount` vẫn giữ số cảnh báo toàn phòng khám** (`L350-370`).
- **Tương tác dữ liệu thiếu liên kết (`Unattributed`):** Không bao giờ đoán bác sĩ từ tên dịch vụ hay lịch sử khám; dữ liệu thiếu `DoctorId` hoặc `DoctorId` không thuộc phòng khám được tách rõ sang hàng **Chưa phân bổ bác sĩ (Unattributed)** trên UI (`DoctorRevenueView.tsx:497-517`).

---

### C.5. Các báo cáo vận hành & tổng quan khác

| Báo cáo | Endpoint & Source | Chỉ số tài chính trả về | Điểm khác biệt quan trọng |
|---|---|---|---|
| **Operations Overview** | `GET /api/v1/reports/overview?date=` (`OperationsOverview.cs:11-80`) | `TotalCollected` (thuần trong ngày `+07:00`, gồm Cancelled & Refund), `OutstandingAmount` (snapshot toàn thời gian, bỏ Cancelled). | Tính `day` theo `+07:00` nhưng `stockDate` (kiểm tra hạn lô thuốc) lại tính theo UTC (`L43`). |
| **Admin Dashboard Summary** | `GET /api/v1/admin/dashboard/summary?date=&clinicId=` (`ReportEndpoints.cs:126-130`) | Tái sử dụng `OperationsOverview`, chạy cho toàn bộ chi nhánh (kể cả chi nhánh inactive) hoặc 1 `clinicId` chỉ định. | Yêu cầu `SuperAdmin` + `reports.view`. |
| **Clinic Dashboard** | `GET /api/v1/reports/dashboard?unit=&from=&to=` (`ClinicDashboard.cs`, `MongoClinicDashboard.cs:10-46`) | `Debts[]` (công nợ nhóm theo bệnh nhân), `Activity.Treatments`, `Procedures[]`. | **`Debts` chỉ tính hóa đơn `Unpaid`/`PartiallyPaid` có `IssuedAt` nằm TRONG kỳ `[start, end)`** — khác với snapshot công nợ toàn thời gian của Financial Dashboard! |
| **Clinical Analytics** | `GET /api/v1/analytics/clinical` (`MongoClinicalAnalyticsService.cs:10-82`, `AnalyticsEndpoints.cs:16-38`) | Thống kê số lượng kế hoạch & top thủ thuật. | **ĐANG LỖI HOÀN TOÀN:** Truy vấn nhầm collection `"treatment_plans"` / `"treatment_steps"` (thực tế là `"treatmentPlans"` / `"treatmentSteps"`) → luôn trả 0; đồng thời thiếu quyền `reports.view`. |

---

### C.6. Bảng đối chiếu công thức giữa các báo cáo

| Tiêu chí | Financial Dashboard (`/financial-dashboard`) | Financial Report (`/financial`) | Doctor Revenue (`/doctor-revenue`) | Clinic Dashboard (`/dashboard`) |
|---|---|---|---|---|
| **Invoiced Revenue** | Non-cancelled, `IssuedAt in [from, to]` | Non-cancelled, `IssuedAt in [from, to]` | Non-cancelled, `IssuedAt in [from, to]` (chia theo dòng `NetAmounts`) | Không tính |
| **Collected Revenue** | Tất cả `Payments` (kể cả Cancelled + Refund âm), `PaidAt in [from, to]` | Giống Financial Dashboard (+ tách 5 method) | Giống Financial Dashboard (replay phân bổ theo dòng/bác sĩ + Unattributed) | Không tính |
| **Expenses** | `Active`, `ExpenseDate in [from, to]` | Không tính | Không tính | Không tính |
| **Outstanding Debt** | Toàn thời gian (non-cancelled) | Toàn thời gian (non-cancelled) | Không tính | **Chỉ hóa đơn `IssuedAt` trong kỳ** |
| **UnallocatedReceipt** | Loại trừ | Loại trừ | Loại trừ | Loại trừ |
| **Timezone mặc định** | `ClinicOffset` (`+07:00`) | **UTC (`+00:00`)** | `ClinicOffset` (`+07:00`) | `ClinicOffset` (`+07:00`) |

---

## D. Phân tích tình huống nghiệp vụ thực tế

> Mọi con số dưới đây được truy vết trực tiếp từ domain logic và handler hiện tại. Giả định mọi thao tác cùng diễn ra tại Clinic A trong cùng kỳ báo cáo `Tháng 12/2026` (trừ khi ghi rõ khác kỳ).

### Tình huống 1: Hóa đơn 10.000.000đ, bệnh nhân thanh toán 4.000.000đ
1. **Trạng thái ban đầu:** Bệnh nhân P chưa có hóa đơn.
2. **Hành động:** (a) Lập hóa đơn `HD-202612-0001` trị giá `10.000.000đ` (`POST /api/v1/invoices`); (b) Ghi nhận thanh toán `4.000.000đ` tiền mặt (`POST /api/v1/invoices/{id}/payments`).
3. **Các bước hệ thống xử lý:**
   - `CreateInvoiceHandler` tạo `Invoice` (`Status = Unpaid`, `SubTotal = TotalAmount = 10.000.000`).
   - `RecordPaymentHandler` → `Invoice.RegisterPayment` kiểm tra `4.000.000 <= 10.000.000`, thêm `Payment(+4.000.000, "Cash", PaidAt = T1)`, tính `OutstandingAmount = 6.000.000 > 0.01` → đổi `Status = PartiallyPaid`.
4. **Dữ liệu thay đổi:** `invoices` thêm 1 document có `status: "PartiallyPaid"`, `payments: [ +4.000.000 ]`.
5. **Kết quả tài chính:** `TotalAmount = 10M`, `PaidAmount = 4M`, `OutstandingAmount = 6M`.
6. **Ảnh hưởng Dashboard:** `InvoicedRevenue = 10M` (`PartiallyPaidCount = 1`), `CollectedRevenue = 4M`, `NetCashFlow = +4M`, `OutstandingDebt = 6M` (P xuất hiện trong `Debtors`).
7. **Quy tắc liên quan:** `Invoice.RegisterPayment` (`Invoice.cs:110-127`), `GetFinancialDashboardHandler.cs:82-155`.

### Tình huống 2: Bệnh nhân thanh toán thêm 6.000.000đ (hoàn tất thanh toán)
1. **Trạng thái ban đầu:** Tiếp nối Tình huống 1 (`TotalAmount = 10M`, `PaidAmount = 4M`, `OutstandingAmount = 6M`, `Status = PartiallyPaid`).
2. **Hành động:** Thanh toán thêm `6.000.000đ` qua `Transfer` (nếu thanh toán `6.500.000đ` trực tiếp sẽ bị chặn `invoice.overpayment`).
3. **Các bước xử lý:** `Invoice.RegisterPayment` kiểm tra `6M <= 6M`, thêm `Payment(+6.000.000, "Transfer", PaidAt = T2)`. `OutstandingAmount = 0 <= 0.01` → `Status = Paid`.
4. **Dữ liệu thay đổi:** `payments: [ +4M (Cash), +6M (Transfer) ]`, `status: "Paid"`.
5. **Kết quả tài chính:** `PaidAmount = 10M`, `OutstandingAmount = 0`. Không thể thanh toán thêm (`invoice.paid`) và không thể hủy hóa đơn (`invoice.paid`).
6. **Ảnh hưởng Dashboard:** `InvoicedRevenue` vẫn là `10M` (`PaidInFullCount = 1`), `CollectedRevenue = 10M` (`TotalTransactionsCount = 2`), `OutstandingDebt = 0` (P biến mất khỏi `Debtors`).
7. **Quy tắc liên quan:** `Invoice.RegisterPayment` (`L114-125`), `Invoice.Cancel` (`L199-200`).

### Tình huống 3: Bệnh nhân được hoàn lại 2.000.000đ (cùng kỳ & khác kỳ)
1. **Trạng thái ban đầu:** Tiếp nối Tình huống 2 (`Status = Paid`, `payments: [ P1(+4M Cash, tháng 11), P2(+6M Transfer, tháng 11) ]`).
2. **Hành động:** Gọi `POST /api/v1/invoices/{id}/payments/{P1.Id}/refund` với `amount = 2.000.000`, `reason = "Hoàn phần thừa"`, `requestId = R1` vào **tháng 12**.
3. **Các bước xử lý:** `RecordRefundService` trong transaction gọi `Invoice.RecordRefund`: kiểm tra `P1.Method == "Cash"` (hợp lệ, không bắt buộc `reference`), `remaining = 4M >= 2M`, thêm `Payment(-2.000.000, "Cash", PaidAt = T3, Id = R1, RefundedPaymentId = P1.Id, RefundedBy = actorId)`. Đổi `Status`: `PaidAmount = 8M > 0` → `PartiallyPaid`. Ghi audit `"invoice.refund"`.
4. **Dữ liệu thay đổi:** `payments` có 3 phần tử `[ +4M, +6M, -2M ]`, `status: "PartiallyPaid"`.
5. **Kết quả tài chính:** `PaidAmount = 8M`, `OutstandingAmount = 2M`. `P1` vẫn còn hạn mức hoàn tiếp tối đa `2M`.
6. **Ảnh hưởng Dashboard:**
   - **Nếu cùng kỳ (tháng 11):** `CollectedRevenue = 10M - 2M = 8M`, `TotalRefunded = 2M`, `OutstandingDebt = 2M`.
   - **Nếu khác kỳ (P1 & P2 ở tháng 11, Refund ở tháng 12):**
     - Kỳ tháng 11 (kỳ trước): `CollectedRevenue = +10M` (giữ nguyên lịch sử).
     - Kỳ tháng 12 (kỳ hiện tại): `CollectedRevenue = -2M` (âm!), `TotalRefunded = 2M`, `NetCashFlow = -2M`, `InvoicedRevenue = 0`, `OutstandingDebt = 2M`.
7. **Quy tắc liên quan:** `Invoice.RecordRefund` (`Invoice.cs:129-172`), `GetFinancialDashboardHandler.cs:82-107`, `GetDoctorRevenueHandler.cs:188-259`.

### Tình huống 4: Hóa đơn đã thanh toán một phần (4.000.000đ) sau đó bị hủy
1. **Trạng thái ban đầu:** Hóa đơn `10M`, đã thu `P1(+4M Cash)` ngày 05/12, `Status = PartiallyPaid`, `OutstandingAmount = 6M`.
2. **Hành động:** (a) Hủy hóa đơn ngày 06/12 (`PATCH /api/v1/invoices/{id}/cancel`); (b) Tùy chọn: hoàn lại `4M` cho `P1` ngày 07/12 (`POST .../refund`).
3. **Các bước xử lý:**
   - Bước (a): `Invoice.Cancel()` cho phép hủy vì `Status != Paid`. Đổi `Status = Cancelled`. **Giữ nguyên `P1(+4M)` trong `Invoice.Payments`.**
   - Bước (b) (nếu thực hiện): `Invoice.RecordRefund` cho phép hoàn tiền dù `Status == Cancelled`, thêm `R1(-4M)` ngày 07/12, **giữ nguyên `Status = Cancelled`** (`Invoice.cs:168`).
4. **Dữ liệu thay đổi:** `status: "Cancelled"`, `payments: [ +4M ]` (sau bước a) hoặc `[ +4M, -4M ]` (sau bước b).
5. **Kết quả tài chính:** Hóa đơn không còn hiệu lực đòi nợ; tiền mặt thực tế được ghi đúng theo các giao dịch vào/ra.
6. **Ảnh hưởng Dashboard (tháng 12):**
   - **Sau bước (a) — Chưa hoàn tiền:** `InvoicedRevenue = 0` (đã loại hóa đơn hủy), `InvoicesCount = 0`, `OutstandingDebt = 0`, nhưng **`CollectedRevenue = +4.000.000đ`** (phòng khám thực tế đang giữ 4 triệu tiền mặt).
   - **Sau bước (b) — Đã hoàn tiền 4M:** `InvoicedRevenue = 0`, `OutstandingDebt = 0`, `CollectedRevenue = +4M - 4M = 0` (biểu đồ ngày 05/12 hiện `+4M`, ngày 07/12 hiện `-4M`), `TotalRefunded = 4M`.
7. **Quy tắc liên quan:** `Invoice.Cancel` (`L197-207`), `Invoice.RecordRefund` (`L168`), tách biệt Sổ hóa đơn vs Sổ dòng tiền trong `GetFinancialDashboardHandler.cs:76-116` và `GetDoctorRevenueHandler.cs:145,167`.

### Tình huống 5: Bệnh nhân thanh toán 5.000.000đ nhưng khoản thu chưa được phân bổ
1. **Trạng thái ban đầu:** Bệnh nhân P nộp trước `5.000.000đ` tiền mặt tại tab Tài chính (`PatientFinanceTab`), chưa chọn dịch vụ/hóa đơn nào (`Items = []`).
2. **Hành động:** `POST /api/v1/invoices/patient/{P}/finance/receipts` với `Amount = 5.000.000`, `Items = []`.
3. **Các bước xử lý:** `PatientFinance.Collect` (`L388-392`) thấy `Items.Count == 0` → ghi 1 bản ghi `UnallocatedReceipt(Id: RequestId, ClinicId, PatientId, Revision, Payment(+5M, "Cash"))` vào collection `"unallocatedReceipts"`. Không chạm collection `"invoices"`.
4. **Dữ liệu thay đổi:** Thêm 1 document vào `"unallocatedReceipts"`.
5. **Kết quả tài chính:** Trên tab tài chính của bệnh nhân P (`PatientFinance.Read`), phiếu thu `5M` hiển thị với số tiền chưa phân bổ `5M`. Khi thu ngân sửa phiếu thu (`PUT .../receipts/{id}?version=...`) để gán `3M` vào hóa đơn H1, hệ thống tạo `Payment(+3M)` trên H1 và giảm `UnallocatedReceipt` còn `2M`.
6. **Ảnh hưởng Dashboard:**
   - **Trước khi phân bổ:** `CollectedRevenue = 0`, `NetCashFlow = 0`, `DoctorRevenue.CollectedAmount = 0`, `CashierShift.SystemCashAmount = 0`! **5.000.000đ này hoàn toàn KHÔNG xuất hiện trên bất kỳ báo cáo hay ca thu ngân nào.**
   - **Sau khi phân bổ 3M vào H1:** `CollectedRevenue` tăng `+3M` (theo `PaidAt` của phiếu thu); `2M` còn lại vẫn chưa vào báo cáo.
7. **Quy tắc liên quan:** `PatientFinance.Collect` (`L382-392`), `MongoInvoiceRepository.cs:22-45, 90-130`. *(Trạng thái thiết kế: Phase 2 & 3 cố ý loại trừ `UnallocatedReceipt` để đồng nhất đối soát; cần quyết định hiển thị chỉ số tham khảo riêng — `NEED BUSINESS CONFIRMATION`.)*

### Tình huống 6: Chi phí 3.000.000đ phát sinh trong kỳ báo cáo
1. **Trạng thái ban đầu:** Trong kỳ đã có `CollectedRevenue = 10M`, chưa có chi phí.
2. **Hành động:** (a) Tạo phiếu chi `3.000.000đ` danh mục `Supplies` (`POST /api/v1/expenses`); (b) Tạo thêm phiếu chi `1.000.000đ` danh mục `Marketing` rồi hủy (`DELETE /api/v1/expenses/{id}`).
3. **Các bước xử lý:** Phiếu 1 có `Status = Active`; Phiếu 2 chuyển `Status = Cancelled` (soft-delete).
4. **Dữ liệu thay đổi:** Collection `"expenses"` có 2 document (`Active 3M` và `Cancelled 1M`).
5. **Kết quả tài chính:** Chỉ phiếu `Active` hợp lệ.
6. **Ảnh hưởng Dashboard:**
   - `FinancialDashboard`: `TotalExpenses = 3.000.000đ` (`ActiveExpensesCount = 1`), `NetCashFlow = 10M - 3M = 7.000.000đ`, `ExpenseBreakdown = [{ Supplies, 3.000.000, 100% }]`. Phiếu `Cancelled` không tác động.
   - `FinancialReport` & `DoctorRevenue`: Không bị ảnh hưởng (không tính chi phí).
7. **Quy tắc liên quan:** `Expense.cs:74-82`, `GetFinancialDashboardHandler.cs:59-61, 122-135, 158-167`.

### Tình huống 7: Bác sĩ hoàn thành điều trị 2.500.000đ nhưng chưa có hóa đơn
1. **Trạng thái ban đầu:** Kế hoạch điều trị của bệnh nhân P có `TreatmentStep` S1 ("Trám răng", `Cost = 2.500.000`, `DoctorId = BS_A`, `Status = InProgress`), chưa có hóa đơn nào.
2. **Hành động:** Chuyển S1 sang `Completed` (`PATCH /api/v1/treatment-plans/{planId}/steps/{S1}/status`).
3. **Các bước xử lý:** `TreatmentStep.ChangeStatus(Completed)` gán `CompletedAt = UtcNow`. Không tạo hóa đơn.
4. **Dữ liệu thay đổi:** `treatmentSteps` cập nhật `status: "Completed"`, `completedAt`.
5. **Kết quả tài chính:** Đã phát sinh sản lượng điều trị nhưng chưa phát sinh công nợ hay doanh thu hóa đơn.
6. **Ảnh hưởng Dashboard:**
   - `DoctorRevenue`: `BS_A` tăng `TreatmentCount = +1`, `CompletedTreatmentValue = +2.500.000đ`; `InvoicedAmount = 0`, `CollectedAmount = 0`. *(Nếu cả `step.DoctorId` và `plan.DoctorId` đều null → tăng `UnattributedTreatmentCount = +1`, `UnattributedCompletedValue = +2.500.000đ`.)*
   - `FinancialDashboard` & `FinancialReport`: **Không thay đổi** (`InvoicedRevenue = 0`, `CollectedRevenue = 0`, `OutstandingDebt = 0`).
   - `PatientFinanceTab`: S1 xuất hiện ở danh sách dịch vụ chưa xuất hóa đơn (`KH-{S1}`) sẵn sàng thu tiền.
7. **Quy tắc liên quan:** `TreatmentStep.cs:109-113`, `GetDoctorRevenueHandler.cs:124-140`, `PatientFinance.Load` (`L93-110`).

### Tình huống 8: Hóa đơn nhiều dịch vụ (có giảm giá, nhiều bác sĩ), nhiều lần thanh toán & hoàn tiền một phần
1. **Trạng thái ban đầu:** Hóa đơn `HD-001` gồm 2 dòng, giảm giá hóa đơn `1.000.000đ`:
   - Line 0: "Implant" `6.000.000đ`, `DoctorId = BS_A`.
   - Line 1: "Nhổ răng" `4.000.000đ`, `DoctorId = BS_B`.
   - `SubTotal = 10M`, `DiscountValue = 1M`, `TotalAmount = 9M`.
2. **Tính giá trị ròng từng dòng (`InvoiceAllocation.NetAmounts([6M, 4M], 1M)`):**
   - Line 0 (`BS_A`): `6/10 * 9M = 5.400.000đ`.
   - Line 1 (`BS_B`): `9M - 5.4M = 3.600.000đ`.
3. **Hành động:**
   - Payment P1 (`7.000.000đ`, không có `Receipt.Allocations` — thu trực tiếp): `ApplySequentialFallback` (FIFO) phân bổ `5.400.000đ` vào Line 0 (`BS_A`) và `1.600.000đ` vào Line 1 (`BS_B`).
   - Payment P2 (`2.000.000đ`, có `Receipt.Allocations`: `[{ LineIndex: 1, Amount: 2.000.000 }]`): phân bổ `2.000.000đ` vào Line 1 (`BS_B`). Hóa đơn → `Paid`.
   - Refund R1 (`3.000.000đ` hoàn cho **P1**):
     - `GetDoctorRevenueHandler` (và `InvoiceAllocation.Replay`) duyệt `paymentLineRemaining[P1] = [Line0: 5.4M, Line1: 1.6M]` theo **thứ tự ngược từ Line 1 về Line 0**:
       - Trừ Line 1 (`BS_B`): `min(3.0M, 1.6M) = 1.600.000đ` (Line 1 của P1 về `0`).
       - Trừ Line 0 (`BS_A`): `min(1.4M, 5.4M) = 1.400.000đ` (Line 0 của P1 còn `4.0M`).
4. **Kết quả trên Doctor Revenue:**
   - `BS_A`: `Invoiced = 5.4M`, `Collected = 5.4M - 1.4M = 4.0M`, `Refund = 1.4M`.
   - `BS_B`: `Invoiced = 3.6M`, `Collected = (1.6M + 2.0M) - 1.6M = 2.0M`, `Refund = 1.6M`.
   - **Tổng kiểm tra đối soát:** `TotalInvoiced = 9.0M`, `TotalCollected = 6.0M` (`= 7M + 2M - 3M`), `TotalRefunded = 3.0M` — **khớp tuyệt đối 100% với Financial Dashboard**.
5. **Biến thể lỗi Allocation trên Payment (Under/Over-allocation):**
   - Nếu P2 `2.0M` chỉ có allocation hợp lệ `1.5M` (Under-allocation): `1.5M` vào `BS_B`, `0.5M` dư vào `UnattributedCollected`.
   - Nếu P2 `2.0M` có allocation bị hỏng tổng `2.5M` (Over-allocation): tăng `DataIntegrityWarningsCount++`, bỏ toàn bộ `Receipt.Allocations`, fallback sang `ApplySequentialFallback` (`2.0M` vào số dư chưa thu của Line 1; nếu vượt tổng số dư dòng thì phần thừa vào `UnattributedCollected`).
6. **Quy tắc liên quan:** `InvoiceAllocation.cs:8-91`, `GetDoctorRevenueHandler.cs:148-334, 384-404`.

### Tình huống 9: Bảo hiểm thanh toán tự động (`InsuranceClaim` → `Paid`)
1. **Trạng thái ban đầu:** Hóa đơn `1.000.000đ`, bệnh nhân đã trả `600.000đ` tiền mặt (`OutstandingAmount = 400.000đ`). Hồ sơ bảo hiểm `BH-202612-0001` đã `Approved` với `ApprovedAmount = 400.000đ`, liên kết `InvoiceId`.
2. **Hành động:** Chuyển hồ sơ sang `Paid` (`PATCH /api/v1/insurance-claims/{id}/status` `{ action: "Paid", reference: "BH-REF-1" }`).
3. **Các bước xử lý:** Trong 1 MongoDB transaction (`UpdateInsuranceClaimStatusHandler.cs:26-65`): cập nhật claim `Status = Paid`, tự động gọi `invoice.RegisterPayment(400.000, "Insurance", ...)` → `invoice.Status = Paid`, `OutstandingAmount = 0`.
4. **Ràng buộc sau đó:** Nếu thu ngân cố hoàn tiền cho khoản `400.000đ` `"Insurance"` → bị chặn HTTP 400 (`invoice.refund_method`, `Invoice.cs:151-153`).
5. **Ảnh hưởng Dashboard:** `FinancialReport.InsuranceCollected = 400.000đ`, `CashCollected = 600.000đ`, `TotalCollected = 1.000.000đ`; `OutstandingDebt = 0`.

---

## E. Tổng hợp quy tắc và ràng buộc quan trọng

| Nhóm quy tắc | Quy tắc & Ràng buộc thực tế trong Source Code | Dẫn chiếu |
|---|---|---|
| **Tính tiền hóa đơn** | `Line.Amount = Qty * UnitPrice`; `SubTotal = SUM(Lines)`; `DiscountValue = DiscountPercent > 0 ? Round(SubTotal * % / 100, 2) : DiscountAmount`; `TotalAmount = Max(0, SubTotal - DiscountValue)`. Không kết hợp `DiscountAmount` + `DiscountPercent` hoặc manual discount + `PromoCode`. | `Invoice.cs:54-60, 86-108`, `CreateInvoiceHandler.cs:67-70` |
| **Thanh toán** | Chỉ nhận `Amount > 0` và `Amount <= OutstandingAmount` trên hóa đơn `Unpaid`/`PartiallyPaid`. 5 phương thức: `Cash`, `Card`, `Transfer`, `Insurance`, `Other`. `OutstandingAmount <= 0.01m` → `Paid`. Hóa đơn `Paid` hoặc `Cancelled` từ chối mọi payment mới. | `Invoice.cs:110-127`, `RecordPaymentHandler.cs:13-14` |
| **Hoàn tiền** | Lưu thành `Payment` có `Amount < 0` + `RefundedPaymentId` + `RefundedBy`. Idempotent theo `RequestId`. Chỉ cho `Cash`/`Card`/`Transfer` (cấm `Insurance`/`Other`). `Card`/`Transfer` bắt buộc có `Reference` không trùng trên cùng hóa đơn. Tổng hoàn trên 1 payment gốc ≤ `original.Amount`. Được phép hoàn trên hóa đơn `Cancelled`. | `Invoice.cs:129-172`, `RecordRefundService.cs:13-42` |
| **Hủy hóa đơn** | Chỉ cấm hủy hóa đơn `Paid` hoặc đã `Cancelled`. Cho phép hủy `Unpaid` và `PartiallyPaid` (giữ nguyên `Payments`, không tự hoàn tiền, không hoàn lượt promo). Hóa đơn hủy bị loại khỏi Doanh thu hóa đơn & Công nợ, nhưng vẫn giữ các Payment/Refund trong Dòng tiền thực thu. | `Invoice.cs:197-207`, `CancelInvoiceHandler.cs`, `GetFinancialDashboardHandler.cs:76-116` |
| **Công nợ** | `OutstandingAmount = Max(0, TotalAmount - PaidAmount)` trên hóa đơn `Status != Cancelled`. `FinancialDashboard`/`FinancialReport`/`OperationsOverview` tính snapshot toàn thời gian; riêng `ClinicDashboard` chỉ tính hóa đơn `IssuedAt` trong kỳ. `UnallocatedReceipt` không tự khấu trừ công nợ. | `Invoice.cs:59`, `GetFinancialDashboardHandler.cs:137-155`, `MongoClinicDashboard.cs:23-25` |
| **Phân bổ phiếu thu** | `InvoiceAllocation.NetAmounts` chia giảm giá tích lũy không sai số làm tròn. `PatientFinance` dùng `RequestId` chống trùng khi tạo và `Version` (SHA-256) chống ghi đè khi sửa/xóa. Phiếu thu đã liên quan hoàn tiền hoặc chuyển khoản đã đối soát VietQR bị khóa sửa/xóa (`invoice.locked`). | `InvoiceAllocation.cs:8-91`, `PatientFinance.cs:149-170, 202, 378-380` |
| **Chi phí** | 10 danh mục `ExpenseCategory` cố định, 2 trạng thái `Active` / `Cancelled` (soft-delete). Chỉ `ExpenseStatus.Active` được cộng vào `FinancialDashboard.TotalExpenses` và `NetCashFlow`. | `Expense.cs:8-110`, `ExpenseCategory.cs`, `GetFinancialDashboardHandler.cs:59-61` |
| **Doanh thu bác sĩ** | Tách biệt 3 chỉ số (`CompletedTreatmentValue`, `InvoicedAmount`, `CollectedAmount`). Fallback bác sĩ: Completed `step ?? plan`; Invoiced `line ?? step ?? plan`; Collected `alloc ?? line ?? step ?? plan`. Refund hoàn ngược (`reverse-order`). Under-allocation đưa phần dư vào `Unattributed`; Over-allocation/allocation hỏng bỏ toàn bộ allocation, fallback tuần tự, tăng `DataIntegrityWarningsCount`. Không tính hoa hồng bác sĩ. | `GetDoctorRevenueHandler.cs:115-404` |
| **ClinicId & RBAC** | Mọi truy vấn tài chính đều phải cô lập theo `ICurrentUser.ClinicId` lấy từ JWT (bỏ qua tham số `clinicId` client gửi, trừ `/admin/dashboard/summary` của `SuperAdmin`). Token được xác thực sống với MongoDB ở mỗi request (`StaffTokenValidation`). | `EndpointConventionBuilderExtensions.cs:11-31`, `StaffTokenValidation.cs:10-40`, `DefaultPermissions.cs` |
| **UTC & ClinicOffset** | Lưu trữ mốc thời gian chuẩn theo UTC (`SystemClock.UtcNow`). Ranh giới ngày/tháng báo cáo và gom nhóm biểu đồ dùng `AppointmentSchedule.ClinicOffset = +07:00` (`> 62` ngày gom tháng, `<= 62` ngày gom ngày). Ngoại lệ đang lệch: `GetFinancialReport` mặc định dùng UTC và số chứng từ `HD-/CA-/BH-` dùng `DateTime.UtcNow`. | `AppointmentSchedule.cs:8`, `GetFinancialDashboardHandler.cs:199-293`, `GetDoctorRevenueHandler.cs:406-496` |

---

## F. Các vấn đề, rủi ro và điểm cần xác nhận với Business Owner

### F.1. Chức năng chưa triển khai hoặc UI bị bỏ sót
1. **Thiếu hoàn toàn Frontend Quản lý Chi phí (Phase 1):** Backend `/api/v1/expenses` đã chạy nhưng chưa có trang, service, type hay mục phân quyền trong `frontend/src/features/staff-admin/permission-catalog.ts`.
2. **UI Cashier Shifts & Insurance Claims bị mồ côi (Orphaned):** `CashierShiftView.tsx` và `InsuranceClaimListView.tsx` (+ services/types) đã viết nhưng không có Next.js route hay link trên sidebar, và thiếu `shifts.*`/`insurance.*` trong `permission-catalog.ts`.
3. **Phase 4 (Quản lý Công nợ bệnh nhân độc lập) & Phase 5 (Quản lý Phiếu thu độc lập):** Chưa triển khai.
4. **Link hỏng `"Xem hóa đơn nợ →"` (`FinancialReportView.tsx:731`):** Trỏ tới `/invoices?patientId=...`, nhưng `InvoiceListView.tsx:64-73` lại hiểu `?patientId=` là mở modal *tạo hóa đơn mới* thay vì lọc danh sách hóa đơn nợ của bệnh nhân đó.
5. **`CreateInvoiceModal.tsx:122-124` & `types/invoice.ts:78-84` thiếu `doctorId`:** Hóa đơn tạo thủ công từ trang `/invoices` không gửi `lines[].doctorId`, khiến toàn bộ doanh thu hóa đơn đó rơi vào `Unattributed` trên báo cáo Doctor Revenue.
6. **Thiếu Endpoint `GET /api/v1/expenses/{id}`:** `POST /api/v1/expenses` trả `Location: /api/v1/expenses/{id}` (`ExpenseEndpoints.cs:41`) nhưng route GET theo ID không tồn tại.
7. **Dead code:** `Application/Billing/RegisterPayment/RegisterPaymentCommand.cs` (không handler/endpoint), `Application/Security/IClinicScopedResource.cs` (0 implementation), `CollectionNames.DiscountPrograms` (không sử dụng).

### F.2. Lỗi bảo mật & Phân tách `ClinicId` (Đã chứng minh trong code)
1. **🚨 Cross-Clinic IDOR trên Treatment Plan Financial Endpoints (`TreatmentPlanEndpoints.cs:144-227`):**
   - `GET /api/v1/treatment-plans/{planId}/financial-summary` (`GetTreatmentPlanFinancialSummaryHandler.cs:26`)
   - `POST /api/v1/treatment-plans/{planId}/apply-promo` (`ApplyPromotionToTreatmentPlanHandler.cs:34`)
   - `DELETE /api/v1/treatment-plans/{planId}/remove-promo` (`RemovePromotionFromTreatmentPlanHandler.cs:29`)
   - Nhóm route thiếu `.RequireClinic()` và cả 3 handler đọc plan bằng `planId` mà **không đối chiếu `plan.ClinicId == currentUser.ClinicId`**.
2. **🚨 Cross-Clinic IDOR trên `TreatmentStep` write handlers (`CreateTreatmentStepHandler.cs:34-40`, `UpdateTreatmentStepHandler.cs:33-40`, `DeleteTreatmentStepHandler.cs:33-39`):** Không kiểm tra `plan.ClinicId == command.ClinicId` / `step.ClinicId == command.ClinicId` / `step.TreatmentPlanId == command.TreatmentPlanId`.
3. **Thiếu phân quyền `reports.view` trên `GET /api/v1/analytics/clinical` (`AnalyticsEndpoints.cs:16-38`):** Bất kỳ nhân viên nào đăng nhập đều gọi được.
4. **Thiếu guard `hasPermission` ở Frontend (`InvoiceListView.tsx`, `InvoiceDetail.tsx`, `/invoices/page.tsx`, `/invoices/[id]/page.tsx`):** Không ẩn nút tạo/thu/hủy hóa đơn theo quyền `invoices.create`/`invoices.pay`.
5. **`CloseCashierShiftHandler` không kiểm tra chủ ca:** Bất kỳ ai có quyền `shifts.manage` trong clinic đều có thể đóng ca của thu ngân khác.

### F.3. Lỗi chức năng, Validation & MongoDB Persistence
1. **🔴 `MongoClinicalAnalyticsService.cs:12-16` sai tên collection:** Truy vấn `"treatment_plans"` & `"treatment_steps"` thay vì `"treatmentPlans"` & `"treatmentSteps"` → API `/api/v1/analytics/clinical` luôn trả 0.
2. **🔴 Validators của Expense không bao giờ được gọi (`ExpenseEndpoints.cs`, `Expenses/*Handler.cs`):** `CreateExpenseValidator`, `UpdateExpenseValidator`, `CancelExpenseValidator` bị bỏ quên → `Amount <= 0` khi tạo gây `ArgumentException` (HTTP 500), không chặn `ExpenseDate == default` hay chuỗi quá dài.
3. **🔴 Index chết trên `invoices` (`MongoIndexInitializer.cs:109-110`):** Đánh index trên `"payments.reference"` (camelCase) trong khi BSON thực tế lưu `"payments.Reference"` (PascalCase) → `FindByTransferReferenceAsync` phải scan toàn bộ.
4. **🔴 `decimal` lưu dưới dạng BSON `String` trên chứng từ tài chính:** `MongoInvoiceRepository.FindByTransferReferenceAsync` (`L63`) chạy `Gt(Amount, 0)` là phép so sánh chuỗi từ điển (`"0.00" > "0"` cho `true`), và ngăn mọi MongoDB aggregation tính tổng phía server.
5. **🔴 Thiếu index nghiêm trọng:** Không có index nào trên `expenses`, `cashierShifts`, `insuranceClaims`, `discountPromos`, `unallocatedReceipts`; thiếu unique index trên `discountPromos.code` và `{ clinicId, invoiceNumber }`; `GetForFinancialReportAsync` quét toàn bộ hóa đơn của clinic do thiếu index trên `payments.PaidAt` và `status`.
6. **Rủi ro biên thời gian `DateTimeOffset` BSON array (`[utcTicks, offsetMinutes]`):** `ExpenseDate` lưu nguyên offset client gửi lên (`Expense.cs:30,64`), khi so sánh `$lte` với mốc UTC (`offset = 0`) tại đúng giây biên có thể trả `false` (`[T, 420] > [T, 0]`).
7. **Lỗi cắt ngày ở Frontend `InvoiceListView.tsx:47-48` & `InsuranceClaimListView.tsx:42-43`:** Gửi chuỗi `YYYY-MM-DD` thô lên `DateTimeOffset? to` khiến ngày kết thúc bị hiểu là `00:00:00`, bỏ sót giao dịch phát sinh trong ngày cuối.
8. **Trùng validator `SignTreatmentPlanCommand`:** Cả `SignTreatmentPlanCommandValidator` và `SignTreatmentPlanValidator` cùng đăng ký DI với luật khác nhau.
9. **Không có `[BsonIgnoreExtraElements]` trên các document tài chính** (ngoại trừ `DoctorDocument`), tiềm ẩn lỗi deserialize khi đổi schema.

### F.4. Nguy cơ sai lệch số liệu, tính trùng, sai công nợ & mất đồng bộ
1. **`UnallocatedReceipt` nằm ngoài mọi báo cáo & ca thu ngân:** Tiền khách nộp trước/tiền dư chưa phân bổ có mặt trong két tiền mặt thực tế và `PatientFinanceTab`, nhưng **vắng mặt** trong `FinancialDashboard`, `FinancialReport`, `DoctorRevenue`, `OperationsOverview`, và `CashierShift`.
2. **Nguy cơ tính trùng doanh thu giữa các ca thu ngân (`GetCurrentCashierShiftHandler.cs:28-55`, `CloseCashierShiftHandler.cs:34-61`):** Cộng toàn bộ thanh toán của **cả phòng khám** trong khung giờ `[StartedAt, now]` thay vì lọc theo `CashierId` → 2 thu ngân mở ca chồng giờ sẽ cộng trùng 100% doanh thu phòng khám; đồng thời bỏ sót phương thức `"Other"`.
3. **Lệch `InvoicedAmount` vs `CollectedAmount` cho hóa đơn bán lẻ `DV-*` trong Doctor Revenue:** `PatientFinance.AddCatalogCharges` (`L341`) tạo `InvoiceLine` có `DoctorId = null` nhưng `Collect` (`L407-408`) lại gán `DoctorId` trên `ReceiptAllocation` → doanh thu hóa đơn rơi vào `UnattributedInvoiced` còn thực thu rơi vào bác sĩ (`Doctor.CollectedAmount > Doctor.InvoicedAmount`).
4. **Lệch giữa `CompletedTreatmentValue` (gross) và `InvoicedAmount` (net):** `CompletedTreatmentValue` cộng `step.Cost` gốc chưa trừ `TreatmentPlan.DiscountAmount`, và vẫn tính các `TreatmentStep` `Completed` nằm trong `TreatmentPlan` đã `Cancelled`.
5. **Lệch tính công nợ giữa các màn hình:** `FinancialDashboard` & `FinancialReport` báo công nợ **toàn thời gian**, trong khi `ClinicDashboard` (`/dashboard`) chỉ báo công nợ của hóa đơn phát hành **trong kỳ**.
6. **Lệch múi giờ giữa `/reports/financial` và `/reports/financial-dashboard`:** Khi không truyền `from`/`to`, `GetFinancialReportHandler` mặc định dùng ngày UTC (`+00:00`), lệch 7 tiếng so với `+07:00` của các báo cáo khác; số chứng từ `HD-/CA-/BH-` cũng sinh tiền tố tháng/ngày theo `DateTime.UtcNow`.
7. **Lệch công thức `DiscountPromo` giữa `POST /promotions/validate` + `TreatmentPlan` vs `CreateInvoiceHandler`:** `ValidateDiscountPromoQueryHandler` (`L73`) tính giảm giá trên toàn bộ `OrderAmount` ngay cả khi `Scope = SpecificServices` và `ApplyPromotionToTreatmentPlanHandler` không tăng `UsedCount` (dùng không giới hạn).
8. **Xóa `TreatmentPlan` / `TreatmentStep` hoặc `DiscountPromo` không kiểm tra tham chiếu:** Có thể làm mồ côi `InvoiceLine.TreatmentStepId` (mất fallback bác sĩ) hoặc làm gãy lịch sử khuyến mãi.
9. **Hóa đơn `TotalAmount == 0` kẹt vĩnh viễn ở trạng thái `Unpaid`:** `RegisterPayment` chặn `Amount <= 0`.
10. **Hủy hóa đơn `PartiallyPaid` hoặc xóa phiếu thu đã tạo `KH-*`/`DV-*`:** Không có cơ chế tự động đối chiếu cảnh báo tiền thừa chưa hoàn trả (khi hủy hóa đơn đã thu 1 phần) hoặc hóa đơn rỗng `Unpaid` còn sót lại sau khi xóa phiếu thu.

### F.5. Nguy cơ xử lý đồng thời (Concurrency) & Transaction
1. **`MongoTransactionRunner.ExecuteAsync` KHÔNG rollback khi trả về `Result.Failure` (`MongoTransactionRunner.cs:24-37`):** Chỉ rollback khi ném exception. Bất kỳ handler nào ghi DB trước khi kiểm tra lỗi tiếp theo sẽ commit dữ liệu nửa vời. Không hỗ trợ lồng transaction (nested call làm mất session ngoài).
2. **Thiếu Idempotency Key cho `POST /api/v1/invoices/{id}/payments`:** Double-click hoặc retry mạng với Cash/Card/Insurance/Other có thể ghi trùng 2 lần thanh toán liên tiếp cho đến khi chạm `OutstandingAmount`.
3. **Race condition sinh số chứng từ (`HD-`, `CA-`, `BH-`):** Tất cả dùng `CountDocumentsAsync + 1` ngoài session/không có unique index → request đồng thời sinh trùng `InvoiceNumber`, `ShiftNumber`, `ClaimNumber`.
4. **Race condition trên `CashierShift` & `Expense` & `DiscountPromo`:**
   - `OpenCashierShiftHandler` và `CloseCashierShiftHandler` đọc DB ngoài transaction → cho phép mở 2 ca `Open` cùng lúc hoặc ghi đè khi đóng ca đồng thời.
   - `Create/Update/CancelExpenseHandler` không dùng transaction và không có `Version` → lost update khi sửa và hủy đồng thời.
   - `MongoDiscountPromoRepository.RecordUsageAsync` (`L149-156`) dùng `$inc` không có điều kiện `usedCount < usageLimit` → vượt `UsageLimit` dưới tải đồng thời.

### F.6. Các điểm cần xác nhận với Business Owner (`NEED BUSINESS CONFIRMATION` / `UNKNOWN`)
1. **`UnallocatedReceipt` trong Financial Dashboard & Cashier Shift (`NEED BUSINESS CONFIRMATION`):** Khoản tiền bệnh nhân tạm ứng/chưa phân bổ có nên hiển thị thành một KPI tham khảo riêng (`Unallocated Deposits`) trên Financial Dashboard và được cộng vào tiền mặt kiểm đếm của Ca thu ngân hay không?
2. **Chính sách hủy hóa đơn đã thanh toán một phần (`NEED BUSINESS CONFIRMATION`):** Hiện hệ thống cho phép hủy hóa đơn `PartiallyPaid` và giữ nguyên `Payments` (buộc hoàn tiền thủ công sau). Nghiệp vụ thực tế có muốn giữ nguyên quy trình 2 bước này, hay chặn hủy khi `PaidAmount > 0` cho đến khi hoàn tiền xong?
3. **Bảo hiểm chi trả sau khi bệnh nhân đã thanh toán đủ (`NEED BUSINESS CONFIRMATION`):** Hiện khi `InsuranceClaim` chuyển `Paid` nhưng hóa đơn đã `OutstandingAmount == 0`, hệ thống bỏ qua không ghi nhận tiền bảo hiểm. Quy trình chuẩn có cần ghi nhận khoản thừa để hoàn lại cho bệnh nhân không?
4. **Sửa hóa đơn `Unpaid` sau khi phát hành (`NEED BUSINESS CONFIRMATION`):** Có cần endpoint `PUT /api/v1/invoices/{id}` cho hóa đơn `Unpaid` hay bắt buộc hủy và lập mới?
5. **Chính sách hoa hồng / lương bác sĩ (`UNKNOWN` / `NEED BUSINESS CONFIRMATION`):** Hiện hệ thống chỉ thống kê doanh thu (Completed / Invoiced / Collected / Refund), chưa có mô hình tính phần trăm hoa hồng hay trừ chi phí vật tư labo theo bác sĩ.
6. **Quy tắc hoàn tiền nhiều bác sĩ trên 1 hóa đơn (`NEED BUSINESS CONFIRMATION`):** Hiện đang dùng quy tắc trừ ngược `reverse-order` (đồng nhất với `InvoiceAllocation.Replay`). Có cần hỗ trợ chỉ định đích danh dòng dịch vụ/bác sĩ bị hoàn tiền trong tương lai không?
7. **`TreatmentStep` đã `Completed` thuộc `TreatmentPlan` bị `Cancelled` (`NEED BUSINESS CONFIRMATION`):** Sản lượng điều trị đã thực hiện trước khi hủy kế hoạch nên tiếp tục tính vào `DoctorRevenue.CompletedTreatmentValue` (hành vi hiện tại) hay loại trừ?
8. **Phạm vi `DiscountPromo` (`NEED BUSINESS CONFIRMATION`):** Mã khuyến mãi hiện áp dụng toàn chuỗi (không có `ClinicId`) — cần xác nhận có cần mã khuyến mãi riêng theo từng chi nhánh hay không, và khi hủy hóa đơn có hoàn lại `UsedCount` không.
9. **Hoàn tiền cho phương thức `Insurance` và `Other` (`NEED BUSINESS CONFIRMATION`):** Hiện `Invoice.RecordRefund` chỉ cho phép `Cash`/`Card`/`Transfer`. Xác nhận có cần quy trình điều chỉnh/hoàn trả riêng cho `Insurance`/`Other` không.
10. **Múi giờ đa chi nhánh (`UNKNOWN`):** Hiện toàn hệ thống hardcode `AppointmentSchedule.ClinicOffset = +07:00`; nếu mở rộng ra ngoài múi giờ UTC+7 cần lưu `TimeZoneId` trên `Clinic`.
