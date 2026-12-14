# Đặc tả Hệ thống — Dental Management System

> **Phiên bản tài liệu:** 1.0  
> **Ngày phân tích:** 2026-09-14  
> **Người phân tích:** Technical Lead / System Analyst  
> **Trạng thái:** Reverse-engineered từ source code hiện tại

---

## I. Tổng quan dự án (Project Overview)

### 1.1 Mục đích chính của hệ thống

**Dental Management System** là một nền tảng quản lý phòng khám nha khoa tư nhân toàn diện (multi-clinic). Hệ thống cho phép:

- Quản lý hồ sơ **bệnh nhân** (Patient) và tiền sử bệnh lý có cấu trúc.
- Quản lý **lịch hẹn khám** (Appointment) theo bác sĩ, phòng khám, phát hiện xung đột lịch.
- Lập và theo dõi **phác đồ điều trị** (Treatment Plan) dài hạn.
- Quản lý **hóa đơn & thanh toán** (Billing/Invoice) với hỗ trợ thanh toán nhiều đợt (partial payment).
- Quản lý **tồn kho vật tư y tế** (Inventory) theo lô hàng với chiến lược FEFO *(First Expired, First Out)*.
- Kê **đơn thuốc** (Prescription) điện tử.
- Xử lý **yêu cầu bảo hiểm** (Insurance Claim).
- Ghi nhật ký **kiểm toán** (Audit Log) đầy đủ cho mọi hành động quan trọng.
- Quản lý **phân quyền** (RBAC) theo phòng khám.

### 1.2 Công nghệ sử dụng

| Tầng | Công nghệ | Chi tiết |
|---|---|---|
| **Backend Runtime** | .NET 10 | ASP.NET Core Minimal API |
| **Backend Language** | C# | Nullable reference types, implicit usings |
| **Database** | MongoDB 6.0 | Document database, multi-collection |
| **MongoDB Driver** | MongoDB.Driver 3.11.2 | Official .NET driver |
| **Container** | Docker / Docker Compose | MongoDB chạy qua `docker-compose.yml` |
| **Frontend Framework** | Next.js (App Router) | React, TypeScript |
| **Frontend Language** | TypeScript | Node.js ≥ 20.9.0 |
| **Frontend HTTP** | Native Fetch API | `ApiClient` wrapper tự viết |
| **CSS** | PostCSS + Tailwind CSS | (postcss.config.mjs) |
| **File Storage** | Chưa cấu hình *(placeholder)* | Sẵn sàng cho GridFS / AWS S3 / Azure Blob |
| **Caching** | *(Chưa có)* | — |
| **Auth** | *(Chưa kích hoạt)* | Code đã chuẩn bị skeleton, đang bị comment |
| **Reference Schema** | PostgreSQL DDL | `databaseshema.sql` — dùng làm mô hình tham chiếu thiết kế |

> [!NOTE]
> `databaseshema.sql` là tài liệu thiết kế nghiệp vụ bằng PostgreSQL DDL (34 bảng, 11 enum), **không** phải schema thực thi. Database thực tế là **MongoDB**, được triển khai qua các `Document` class và `Collection` trong code C#.

---

## II. Kiến trúc hệ thống & Cấu trúc thư mục (Architecture & Folder Structure)

### 2.1 Pattern kiến trúc

Hệ thống áp dụng **Clean Architecture** (còn gọi là Onion Architecture) được tổ chức thành 4 layer riêng biệt, tuân thủ **Dependency Rule** — dependency chỉ được trỏ từ ngoài vào trong:

```
┌─────────────────────────────────────────┐
│          DentalManagement.Api           │  ← Presentation Layer (Minimal API)
│  (Extensions, Middleware, Contracts)    │
└───────────────────┬─────────────────────┘
                    │ phụ thuộc vào
┌───────────────────▼─────────────────────┐
│      DentalManagement.Infrastructure    │  ← Infrastructure Layer
│  (MongoDB, FileStorage, Transactions)   │
└───────────────────┬─────────────────────┘
                    │ phụ thuộc vào
┌───────────────────▼─────────────────────┐
│       DentalManagement.Application      │  ← Application Layer (Use Cases)
│  (Commands, Queries, Abstractions)      │
└───────────────────┬─────────────────────┘
                    │ phụ thuộc vào
┌───────────────────▼─────────────────────┐
│         DentalManagement.Domain         │  ← Domain Layer (Core Business)
│   (Entities, Value Objects, Enums)      │
└─────────────────────────────────────────┘
```

Ngoài ra, code áp dụng thêm:
- **CQRS Pattern** (nhẹ, không dùng MediatR): `ICommandHandler<TCommand, TResult>` và `IQueryHandler<TQuery, TResult>` tự viết.
- **Result Pattern**: Class `Result<T>` thay thế việc ném exception cho business logic failures.
- **Domain Events**: `AggregateRoot` có danh sách `_domainEvents` — cơ sở hạ tầng cho Event-Driven patterns.
- **Repository Pattern**: Abstractions nằm ở Application layer, implementations ở Infrastructure layer.

### 2.2 Cấu trúc thư mục chi tiết

```
WEB/
├── docker-compose.yml              # Khởi động MongoDB local (port 27017)
├── databaseshema.sql               # PostgreSQL DDL — tài liệu tham chiếu thiết kế nghiệp vụ
├── DentalManagement.sln            # Solution file .NET
│
├── src/
│   ├── DentalManagement.Api/                   # [PRESENTATION] Minimal API host
│   │   ├── Program.cs                          # Entry point, composition root
│   │   ├── Extensions/
│   │   │   ├── ServiceCollectionExtensions.cs  # Đăng ký DI, CORS policy
│   │   │   ├── ApplicationBuilderExtensions.cs # Pipeline: Exception handler, CORS, HTTPS
│   │   │   └── EndpointRouteBuilderExtensions.cs # Khai báo routes (/health, /api/v1/...)
│   │   ├── Contracts/
│   │   │   └── ApiResponse.cs                  # Wrapper response: ApiResponse<T>, PagedResponse<T>
│   │   └── Middleware/
│   │       └── ApiExceptionHandler.cs          # Placeholder cho exception mapping
│   │
│   ├── DentalManagement.Application/           # [USE CASES] Business logic điều phối
│   │   ├── Common/
│   │   │   ├── ICommandHandler.cs              # Interface command handler (write)
│   │   │   ├── IQueryHandler.cs                # Interface query handler (read)
│   │   │   └── PagedQuery.cs                   # Paging helper (max 100 items/page)
│   │   ├── Abstractions/
│   │   │   ├── Persistence/                    # Repository interfaces (IPatientRepository, ...)
│   │   │   └── Services/                       # Service interfaces (IClock, ICurrentUser, IFileStorage)
│   │   ├── Appointments/CreateAppointment/     # Use case: Tạo lịch hẹn
│   │   ├── Patients/CreatePatient/             # Use case: Tạo bệnh nhân (có Handler đầy đủ)
│   │   └── Billing/RegisterPayment/            # Use case: Ghi nhận thanh toán
│   │
│   ├── DentalManagement.Domain/                # [DOMAIN] Core business entities
│   │   ├── Common/                             # Base classes: Entity, AggregateRoot, AuditableEntity, Result
│   │   ├── Appointments/                       # Aggregate: Appointment + enum AppointmentStatus
│   │   ├── Patients/                           # Aggregate: Patient + record MedicalHistoryItem
│   │   ├── Billing/                            # Aggregate: Invoice + InvoiceLine + Payment
│   │   ├── Inventory/                          # Entity: InventoryBatch
│   │   ├── Clinics/                            # Entity: Clinic
│   │   ├── Catalog/                            # Record: ServiceCatalogItem
│   │   ├── Identity/                           # Record: RoleAssignment
│   │   ├── Treatments/                         # Enum: TreatmentPlanStatus
│   │   ├── Prescriptions/                      # Đơn thuốc và vòng đời đơn
│   │   ├── Insurance/                          # Enum: InsuranceClaimStatus
│   │   └── Auditing/                           # Enum: AuditAction
│   │
│   └── DentalManagement.Infrastructure/        # [INFRA] Triển khai kỹ thuật cụ thể
│       ├── Persistence/
│       │   ├── MongoDatabaseContext.cs         # Gateway đến các MongoDB collection
│       │   ├── MongoDbOptions.cs               # Config binding (ConnectionString, DatabaseName)
│       │   ├── CollectionNames.cs              # Hằng số tên collection (17 collections)
│       │   ├── MongoSessionAccessor.cs         # Truyền session qua AsyncLocal (transaction-aware)
│       │   ├── MongoSerializationConfiguration.cs # UUID subtype 4 (chuẩn BSON)
│       │   ├── Documents/                      # DTO mapping MongoDB ↔ Domain
│       │   ├── Mappings/                       # Mapper: Domain ↔ Document
│       │   ├── Repositories/                   # Concrete repos: MongoPatientRepository, MongoAppointmentRepository
│       │   └── Indexes/                        # Tạo index khi khởi động app (Hosted Service)
│       ├── Storage/
│       │   └── NotConfiguredFileStorage.cs     # Placeholder, throw NotSupportedException
│       ├── Transactions/
│       │   └── MongoTransactionRunner.cs       # MongoDB multi-document ACID transaction
│       └── DependencyInjection/
│           └── ServiceCollectionExtensions.cs  # Wiring toàn bộ Infrastructure vào DI container
│
├── frontend/                                   # [FRONTEND] Next.js App Router
│   └── src/
│       ├── app/
│       │   ├── (auth)/                         # Route group: Login, Register
│       │   └── (dashboard)/                    # Route group: Toàn bộ giao diện chính
│       │       ├── appointments/               # Trang quản lý lịch hẹn
│       │       ├── patients/                   # Trang quản lý bệnh nhân
│       │       ├── invoices/                   # Trang hóa đơn
│       │       ├── billing/                    # Trang thanh toán
│       │       ├── inventory/                  # Trang tồn kho
│       │       ├── prescriptions/              # Trang đơn thuốc
│       │       ├── treatment-plans/            # Trang phác đồ điều trị
│       │       ├── insurance/                  # Trang bảo hiểm
│       │       └── settings/                   # Trang cài đặt
│       ├── features/                           # UI components theo domain
│       ├── services/                           # HTTP service layer (apiClient wrappers)
│       ├── types/                              # TypeScript type definitions
│       └── lib/
│           ├── api-client.ts                   # Fetch-based HTTP client với error handling
│           └── env.ts                          # Environment variables
│
└── tests/
    ├── DentalManagement.Domain.Tests/          # Unit tests cho Domain layer
    ├── DentalManagement.Application.Tests/     # Unit tests cho Application layer
    ├── DentalManagement.Infrastructure.Tests/  # Integration tests Infrastructure
    └── DentalManagement.Api.Tests/             # Integration/E2E tests API
```

---

## III. Cấu trúc Dữ liệu (Data Models / Database Schema)

### 3.1 Hierarchy của Domain Base Classes

```
Entity (Id: Guid)
  └── AggregateRoot (+ DomainEvents: List<IDomainEvent>)
        └── AuditableEntity (+ CreatedAt, UpdatedAt, Touch())
```

> [!IMPORTANT]
> Tất cả các Aggregate đều kế thừa `AuditableEntity`, nghĩa là tự động có audit timestamps và khả năng phát Domain Events.

### 3.2 Các Entity / Aggregate cốt lõi trong Domain Layer

#### 🦷 Patient (Bệnh nhân)
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `Id` | `Guid` | Primary key |
| `ClinicId` | `Guid` | FK → Clinic (multi-clinic support) |
| `PatientCode` | `string?` | Mã bệnh nhân (unique per clinic) |
| `FullName` | `string` | Họ tên (required) |
| `DateOfBirth` | `DateOnly?` | Ngày sinh |
| `PhoneNumber` | `string?` | Số điện thoại |
| `MedicalHistory` | `List<MedicalHistoryItem>` | Tiền sử bệnh lý (embedded collection) |

**`MedicalHistoryItem`** là Value Object: `{ Type, Name, Severity?, Note?, UpdatedAt }`

**Behavior**: `UpdateContact()`, `AddMedicalHistory()`

---

#### 📅 Appointment (Lịch hẹn)
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `Id` | `Guid` | Primary key |
| `PatientId` | `Guid` | FK → Patient |
| `DoctorId` | `Guid` | FK → User (Doctor) |
| `ClinicId` | `Guid` | FK → Clinic |
| `StartsAt` | `DateTimeOffset` | Thời gian bắt đầu |
| `EndsAt` | `DateTimeOffset?` | Thời gian kết thúc (nullable) |
| `Status` | `AppointmentStatus` | Pending / Confirmed / Completed / Cancelled / NoShow |
| `Reason` | `string?` | Lý do khám |

**Behavior**: `Confirm()` (chỉ từ Pending), `Cancel()` (không thể cancel Completed/Cancelled)

**Validation**: `EndsAt` phải sau `StartsAt` (check tại constructor)

---

#### 🧾 Invoice (Hóa đơn)
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `Id` | `Guid` | Primary key |
| `PatientId` | `Guid` | FK → Patient |
| `ClinicId` | `Guid` | FK → Clinic |
| `InvoiceNumber` | `string` | Số hóa đơn (unique per clinic) |
| `Status` | `InvoiceStatus` | Unpaid / PartiallyPaid / Paid / Cancelled |
| `DiscountAmount` | `decimal` | Số tiền giảm giá |
| `TotalAmount` | `decimal` | Tổng tiền (computed: Σ Lines - Discount) |
| `PaidAmount` | `decimal` | Đã thanh toán (computed: Σ Payments) |
| `OutstandingAmount` | `decimal` | Còn lại (computed: Total - Paid, min 0) |
| `Lines` | `List<InvoiceLine>` | Chi tiết dịch vụ (embedded) |
| `Payments` | `List<Payment>` | Lịch sử thanh toán (embedded) |

**`InvoiceLine`**: `{ Description, Quantity, UnitPrice }` → `Amount = Quantity × UnitPrice`

**`Payment`**: `{ Amount, Method, PaidAt, Reference? }`

**Behavior**: `AddLine()`, `RegisterPayment()` — tự động cập nhật Status khi `OutstandingAmount == 0`

---

#### 📦 InventoryBatch (Lô vật tư)
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `Id` | `Guid` | Primary key |
| `ClinicId` | `Guid` | FK → Clinic |
| `InventoryItemId` | `Guid` | FK → InventoryItem |
| `BatchNumber` | `string` | Số lô hàng |
| `ExpirationDate` | `DateOnly` | Hạn sử dụng |
| `QuantityOnHand` | `int` | Số lượng tồn kho |

**Behavior**: `Consume(quantity)` — kiểm tra đủ hàng và trừ tồn kho.

> [!NOTE]
> `InventoryBatch` kế thừa `Entity`, **không** phải `AuditableEntity` — entity này là leaf, không cần domain events.

---

#### 🏥 Clinic (Phòng khám)
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `Id` | `Guid` | Primary key |
| `Name` | `string` | Tên phòng khám |
| `Address` | `string` | Địa chỉ |

---

#### 🔑 RoleAssignment (Phân quyền)
Value Object: `{ RoleId, ClinicId?, AssignedAt, AssignedBy? }`  
Hỗ trợ phân quyền **per-clinic** (ClinicId nullable cho system-wide roles).

---

#### 📋 ServiceCatalogItem (Danh mục dịch vụ)
Value Object/Record: `{ Id, Code, Name, UnitPrice, IsActive }`

---

### 3.3 Enums nghiệp vụ quan trọng

| Enum | Giá trị | Dùng ở đâu |
|---|---|---|
| `AppointmentStatus` | Pending, Confirmed, Completed, Cancelled, NoShow | Appointment |
| `InvoiceStatus` | Unpaid, PartiallyPaid, Paid, Cancelled | Invoice |
| `TreatmentPlanStatus` | InProgress, Completed, Paused, Cancelled | TreatmentPlan |
| `PrescriptionStatus` | Draft, Issued, Cancelled, Dispensed | Prescription |
| `InsuranceClaimStatus` | Processing, Approved, Rejected, Paid | InsuranceClaim |
| `AuditAction` | Create, Update, Delete, View, SignIn, SignOut, Export | AuditLog |

### 3.4 MongoDB Collections (18 collections trong hệ thống)

Quản lý tập trung tại `CollectionNames.cs` và khởi tạo tự động bởi `MongoIndexInitializer` + `DatabaseSeedHostedService`:

```
users                 — Tài khoản người dùng
roles                 — Vai trò hệ thống
refresh_tokens        — Phiên đăng nhập (TTL Index tự hủy)
patientPortalAccess   — Mã kích hoạt và phiên cổng bệnh nhân, lưu giá trị băm
clinics               — Phòng khám / Chi nhánh
doctors               — Hồ sơ bác sĩ (kèm lịch trực tuần hoàn)
patients              — Hồ sơ bệnh nhân (có embedded medicalHistory)
appointments          — Lịch hẹn (có embedded plannedServices)
treatmentPlans        — Phác đồ điều trị
services              — Danh mục dịch vụ
medicalImages         — Ảnh X-quang, hình ảnh y tế
inventoryItems        — Danh mục vật tư
inventoryBatches      — Lô vật tư (FEFO)
inventoryTransactions — Giao dịch kho
prescriptions         — Đơn thuốc
invoices              — Hóa đơn (có embedded lines + payments)
discountPrograms      — Chương trình giảm giá / Voucher
insuranceClaims       — Yêu cầu bảo hiểm
auditLogs             — Nhật ký kiểm toán (append-only)
```

### 3.5 Sơ đồ quan hệ chính

```mermaid
erDiagram
    Clinic ||--o{ Patient : "có nhiều"
    Clinic ||--o{ Appointment : "tổ chức"
    Clinic ||--o{ Invoice : "phát hành"
    Clinic ||--o{ InventoryBatch : "quản lý"

    Patient ||--o{ Appointment : "đặt"
    Patient ||--o{ Invoice : "được xuất"
    Patient }o--o{ MedicalHistoryItem : "embedded"

    Appointment }o--|| Patient : "cho"
    Appointment }o--|| Doctor : "với"

    Invoice }o--o{ InvoiceLine : "embedded"
    Invoice }o--o{ Payment : "embedded"

    InventoryBatch }o--|| InventoryItem : "thuộc"

    User ||--o{ RoleAssignment : "được gán"
    RoleAssignment }o--o| Clinic : "tại (optional)"
```

---

## IV. Danh sách các Use Cases & API cốt lõi (Core Features)

### 4.1 Cấu trúc API Base

- **Base URL**: `/api/v1`
- **Health Check**: `GET /health` → `{ status: "healthy", service: "DentalManagement.Api" }`
- **Response format**: `ApiResponse<T>` (single), `PagedResponse<T>` (list)
- **Paging**: `?page=1&pageSize=20` (max 100 items/page)
- **Error format**: RFC 7807 ProblemDetails

### 4.2 Nhóm theo Actor

> [!NOTE]
> Các bảng use case mô tả phạm vi thiết kế. JWT và phân quyền API đã hoạt động. Các hạng mục đang dùng được được ghi trong bảng trạng thái cuối tài liệu.

---

#### 👤 Actor: Lễ tân / Tiếp đón (Receptionist)

| Tính năng | Endpoint (suy luận) | Mô tả |
|---|---|---|
| Tạo bệnh nhân mới | `POST /api/v1/patients` | Tạo hồ sơ bệnh nhân, kiểm tra trùng mã bệnh nhân per-clinic |
| Danh sách bệnh nhân | `GET /api/v1/patients` | Phân trang |
| Đặt lịch hẹn | `POST /api/v1/appointments` | Kiểm tra xung đột lịch bác sĩ |
| Danh sách lịch hẹn | `GET /api/v1/appointments` | Phân trang |
| Xác nhận lịch hẹn | `PUT /api/v1/appointments/{id}/confirm` | Chuyển Pending → Confirmed |
| Hủy lịch hẹn | `PUT /api/v1/appointments/{id}/cancel` | Không thể hủy Completed |
| Tạo hóa đơn | `POST /api/v1/invoices` | Khởi tạo hóa đơn cho bệnh nhân |
| Ghi nhận thanh toán | `POST /api/v1/invoices/{id}/payments` | Ghi nhận 1 lần thanh toán (partial ok) |
| Danh sách hóa đơn | `GET /api/v1/invoices` | Phân trang |

---

#### 👨‍⚕️ Actor: Bác sĩ (Doctor)

| Tính năng | Endpoint (suy luận) | Mô tả |
|---|---|---|
| Xem hồ sơ bệnh nhân | `GET /api/v1/patients/{id}` | Xem đầy đủ tiền sử bệnh lý |
| Cập nhật hồ sơ bệnh nhân | `PUT /api/v1/patients/{id}` | Cập nhật thông tin liên hệ |
| Thêm tiền sử bệnh lý | `POST /api/v1/patients/{id}/medical-history` | Thêm item vào embedded collection |
| Tạo phác đồ điều trị | `POST /api/v1/treatment-plans` | Lập kế hoạch điều trị dài hạn |
| Kê đơn thuốc | `POST /api/v1/patients/{patientId}/prescriptions` | Lưu nháp. Bác sĩ có thể sửa nháp và phát hành qua `POST /{id}/issue`. |
| Cấp phát thuốc | `POST /api/v1/patients/{patientId}/prescriptions/{id}/dispense` | Cấp phát đơn đã phát hành bằng FEFO trong một giao dịch MongoDB. |
| Upload ảnh y tế | `POST /api/v1/medical-images` | Upload X-Quang, ảnh chụp |
| Nhập vật tư đã dùng | `POST /api/v1/inventory/consume` | Trừ tồn kho lô hàng FEFO |

---

#### 🏢 Actor: Quản lý phòng khám (Clinic Manager)

| Tính năng | Endpoint (suy luận) | Mô tả |
|---|---|---|
| Quản lý danh mục dịch vụ | `CRUD /api/v1/services` | Bảng giá dịch vụ |
| Quản lý tồn kho | `GET /api/v1/inventory` | Xem tồn kho theo phòng khám |
| Nhập kho vật tư | `POST /api/v1/inventory/batches` | Nhập lô hàng mới với hạn dùng |
| Tạo chương trình giảm giá | `POST /api/v1/discount-programs` | Voucher, khuyến mãi |
| Xử lý yêu cầu bảo hiểm | `PUT /api/v1/insurance-claims/{id}` | Cập nhật trạng thái claim |
| Xem audit log | `GET /api/v1/audit-logs` | Nhật ký hoạt động hệ thống |

---

#### ⚙️ Actor: System Admin

| Tính năng | Endpoint (suy luận) | Mô tả |
|---|---|---|
| Quản lý phòng khám | `CRUD /api/v1/clinics` | Tạo/quản lý chi nhánh |
| Quản lý tài khoản | `CRUD /api/v1/users` | Tài khoản người dùng |
| Phân quyền | `POST /api/v1/users/{id}/roles` | Gán role per-clinic |
| Quản lý vai trò | `CRUD /api/v1/roles` | Danh mục vai trò và quyền hạn |

---

## V. Xử lý nghiệp vụ phức tạp (Complex Business Logic)

### 5.1 Luồng Thanh toán Hóa đơn (Invoice Payment Flow)

Đây là một trong những luồng phức tạp nhất bởi nó cần đảm bảo **tính nhất quán tài chính** (financial consistency) trong môi trường MongoDB — vốn không hỗ trợ transaction mặc định trên nhiều document.

**Chuỗi xử lý:**

```
Client POST /api/v1/invoices/{id}/payments
  │
  ▼ [Application Layer]
RegisterPaymentHandler.Handle(RegisterPaymentCommand)
  │
  ├─► ITransactionRunner.ExecuteAsync(...)     ← Bọc toàn bộ operation trong MongoDB ACID transaction
  │       │
  │       ├─► IInvoiceRepository.GetByIdAsync()  ← Load Invoice document từ MongoDB
  │       │
  │       ├─► invoice.RegisterPayment(payment)    ← DOMAIN LOGIC tại đây:
  │       │       ├── Kiểm tra invoice không bị Cancelled
  │       │       ├── Kiểm tra Amount > 0 và Amount ≤ OutstandingAmount
  │       │       ├── Thêm Payment vào embedded _payments list
  │       │       └── Tự động cập nhật Status:
  │       │             OutstandingAmount == 0 → Paid
  │       │             OutstandingAmount > 0  → PartiallyPaid
  │       │
  │       └─► IInvoiceRepository.ReplaceAsync()  ← Ghi toàn bộ document đã thay đổi
  │
  ▼ [Infrastructure Layer — MongoTransactionRunner]
  1. Client.StartSessionAsync()                  ← Tạo MongoDB session
  2. MongoSessionAccessor.Current = session      ← Truyền session qua AsyncLocal
  3. session.StartTransaction()
  4. Repository.ReplaceAsync()
       → Kiểm tra sessionAccessor.Current != null
       → Dùng ReplaceOneAsync(session, ...) nếu có session
  5. session.CommitTransactionAsync()
  6. MongoSessionAccessor.Current = null         ← Cleanup
```

**Điểm thiết kế đáng chú ý:**

- `MongoSessionAccessor` dùng `AsyncLocal<IClientSessionHandle?>` để truyền session ngầm qua call stack, **không** cần inject session vào từng method signature. Repository tự phát hiện có đang trong transaction hay không.
- Tất cả business rules (validate amount, update status) nằm trong **Domain Entity**, không lọt ra Application hay Infrastructure.
- `OutstandingAmount` và `TotalAmount` là **computed properties** — không lưu trong DB, tính lại mỗi khi load document.

---

### 5.2 Luồng Kiểm tra Xung đột Lịch Bác sĩ (Appointment Conflict Detection)

Khi đặt lịch hẹn mới, hệ thống phải đảm bảo bác sĩ không bị double-booking.

**Chuỗi xử lý:**

```
Client POST /api/v1/appointments
  │
  ▼ [Application Layer]
CreateAppointmentHandler.Handle(CreateAppointmentCommand)
  │
  ├─► IAppointmentRepository.HasDoctorConflictAsync(
  │       doctorId, startsAt, endsAt, excludingAppointmentId)
  │       │
  │       └─► [Infrastructure — MongoAppointmentRepository]
  │             MongoDB Query với bộ lọc phức hợp:
  │             WHERE doctorId = @doctorId
  │               AND status != 'Cancelled'        ← Bỏ qua lịch đã hủy
  │               AND startsAt < @requestedEnd     ← Overlap check (start của lịch cũ phải trước end mới)
  │               AND (endsAt IS NULL               ← Lịch không có end time
  │                    OR endsAt > @startsAt)       ← HOẶC end của lịch cũ sau start mới
  │               AND id != @excludingId            ← Loại trừ chính lịch đang edit (reschedule)
  │
  ├─► if (conflict) → return Result.Failure("appointment.conflict", "...")
  │
  └─► Tạo Appointment entity mới → AddAsync() → return Result.Success(id)
```

**Điểm thiết kế đáng chú ý:**

- **Interval Overlap Algorithm**: Công thức kiểm tra chồng lịch là `(A.start < B.end) AND (A.end > B.start)`. Code xử lý trường hợp `endsAt = null` (lịch hẹn không có giờ kết thúc) bằng cách mặc định cộng thêm 30 phút: `requestedEnd = endsAt ?? startsAt.AddMinutes(30)`.
- **Index hỗ trợ**: Index `ix_appointments_clinic_doctor_starts_at` trên `(clinicId, doctorId, startsAt)` được tạo tự động lúc khởi động app bởi `MongoIndexInitializerHostedService`, đảm bảo query conflict check chạy nhanh.
- **Business Rule trong Domain**: Constructor của `Appointment` validate `endsAt > startsAt`, ném `ArgumentException` ngay khi tạo entity — không cần validation ở tầng Application.
- **MongoDB Index Initialization**: Được triển khai qua `IHostedService` — chạy một lần khi app khởi động, idempotent (không lỗi nếu index đã tồn tại), bao gồm cả index FEFO cho inventory.

---

## Chạy bản production

- Dùng cấu hình production có Caddy để chạy Next.js, ASP.NET API, MongoDB và Redis cùng một địa chỉ HTTPS. [Hướng dẫn triển khai và nghiệm thu production](docs/PRODUCTION_DEPLOYMENT.md)
- Với hạ tầng có proxy và frontend riêng, `docker compose -f docker-compose.yml up --build` khởi động API, MongoDB replica set và Redis. Cấu hình `FRONTEND_ORIGIN` và `NEXT_PUBLIC_API_BASE_URL` theo các URL HTTPS của hệ thống.
- Đặt mật khẩu riêng cho MongoDB và Redis cùng khóa ký JWT ngẫu nhiên tối thiểu 32 byte. Đặt `BOOTSTRAP_ADMIN_EMAIL` và `BOOTSTRAP_ADMIN_PASSWORD` để tạo quản trị viên đầu tiên. Sau khi đăng nhập và tạo chi nhánh từ màn hình **Chi nhánh**, gỡ hai biến bootstrap khỏi cấu hình. Nếu chuyển dữ liệu từ môi trường từng bật seed mẫu, hãy thu hồi tài khoản và phiên mẫu trước khi sử dụng.
- API lưu tệp ảnh trong volume `medical_images`. Sao lưu volume này cùng dữ liệu MongoDB để khôi phục đầy đủ hồ sơ. [Hướng dẫn sao lưu và khôi phục](docs/BACKUP_AND_RECOVERY.md)
- Bản production mở bàn khám, đơn thuốc, tổng quan chi nhánh, quản trị toàn chuỗi và cổng bệnh nhân. SuperAdmin vào **Quản trị nhân sự** để gán quyền theo chi nhánh, vô hiệu hóa tài khoản và tra nhật ký thay đổi. Khi Next.js gọi API qua địa chỉ nội bộ, cấu hình `PORTAL_API_BASE_URL` cho tiến trình Next.js. Đặt `PORTAL_ORIGIN` thành origin HTTPS công khai của Next.js nếu reverse proxy thay đổi origin mà Next.js nhận được.
- Dùng `/health/live` để kiểm tra tiến trình API và `/health` để kiểm tra API đã kết nối Redis và primary của MongoDB replica set.

## Phụ lục: Trạng thái hiện tại & Roadmap kỹ thuật

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Nhân viên và chi nhánh | Có API và giao diện | Đăng nhập JWT, refresh token, đổi chi nhánh và CRUD chi nhánh. |
| Hồ sơ và lịch hẹn | Có API và giao diện | Hồ sơ, sơ đồ răng, lịch sử khám, kiểm tra ca trực, tiếp đón, bàn khám và xem ảnh JPEG/PNG. Trình xem hỗ trợ phim DICOM Part 10 xám 8/16 bit không nén Little Endian, chuyển khung và chỉnh cửa sổ. |
| Phác đồ | Có API và giao diện | Tạo, sửa nội dung, đổi trạng thái phác đồ và quản lý hạng mục theo bệnh nhân. |
| Kê đơn | Có API và giao diện | Bác sĩ được phân công có thể lập nháp, phát hành, hủy và in đơn theo hồ sơ bệnh nhân. Tài khoản có quyền cấp phát xuất thuốc trong kho theo FEFO. Nếu bất kỳ dòng nào thiếu tồn, giao dịch hoàn tác toàn bộ. |
| Quản trị nhân sự | Có API và giao diện | SuperAdmin quản lý tài khoản, vai trò tùy chỉnh, phân công chi nhánh và nhật ký thay đổi. Đổi quyền được áp dụng khi kiểm tra JWT. Vô hiệu hóa tài khoản thu hồi cả phiên truy cập và phiên làm mới. |
| Kiểm toán | Có API và giao diện | Ghi nhận lượt mở chi tiết hồ sơ, đăng nhập thất bại và thao tác quản trị. SuperAdmin xem cảnh báo theo ngưỡng và xuất CSV sau khi nhập lại mật khẩu. |
| Tổng quan vận hành | Có API và giao diện | Lịch hẹn, thực thu theo ngày giờ Việt Nam, công nợ và cảnh báo tồn kho hiện tại theo chi nhánh và toàn chuỗi. Màn hình làm mới sau mỗi phút khi đang mở. |
| Cổng bệnh nhân | Có luồng tự tạo hồ sơ, kích hoạt, Google và OTP | Bệnh nhân dùng mã một lần để xem lịch hẹn, toa đã phát hành và gửi yêu cầu đặt lịch. Có thể đăng nhập Google hoặc bằng OTP sau khi cấu hình và liên kết. [Cấu hình OTP SMS](docs/PATIENT_OTP.md) |
| Kho vật tư | Có API và giao diện | Quản lý nhà cung cấp theo chi nhánh, lập phiếu nhập/xuất nhiều dòng, xuất hủy theo lô, kiểm kê và điều chuyển. |
| Thu ngân | Có đối soát theo chi nhánh | Hóa đơn, thanh toán, hoàn tiền, chốt ca, báo cáo và xử lý giao dịch VietQR. Kênh nhận sự kiện đã có API và chờ kết nối dịch vụ ngân hàng. [Hướng dẫn đối soát VietQR](docs/VIETQR_RECONCILIATION.md) |
| Kiểm thử và vận hành | Một phần | Có test .NET, OTP, DICOM, Playwright, luồng tích hợp trên MongoDB/Redis và endpoint health check. Đã diễn tập phục hồi dữ liệu tổng hợp, index và tệp DICOM trên môi trường cách ly. Còn cần xác minh trên máy chủ cuối và di trú dữ liệu cũ nếu có. |

Phim DICOM dùng mã hóa nén, ảnh màu hoặc thông số hiển thị riêng theo từng khung vẫn cần trình xem chuyên dụng. [DICOM PS3.10](https://dicom.nema.org/medical/dicom/2025e/output/html/part10.html), [DICOM PS3.5](https://dicom.nema.org/medical/dicom/2026a/output/html/part05.html), [DICOM PS3.3 VOI LUT](https://dicom.nema.org/medical/dicom/current/output/chtml/part03/sect_c.11.2.html)

## Cổng bệnh nhân

Bệnh nhân đăng ký tại `/portal/register`, sau đó tạo hồ sơ tại chi nhánh (chọn chi nhánh, SĐT, ngày sinh, đồng ý lưu thông tin) và dùng cổng ngay. Hồ sơ ở trạng thái Chờ xác minh, chưa có mã.

### Đăng nhập bằng mã bệnh nhân

- Trong **Bệnh nhân**, nhân viên có thể tìm theo email và nhập địa chỉ khi tạo hồ sơ. Người sửa email nhận mã cần quyền quản lý cổng bệnh nhân. Kiểm tra địa chỉ với bệnh nhân trước khi lưu.
- Tại `/portal/login`, nhập mã bệnh nhân và ngày sinh theo dạng `DDMMYYYY` hoặc `DD/MM/YYYY`. Bước này tìm hồ sơ đã xác minh tại một chi nhánh đang hoạt động. Người có hồ sơ ở nhiều chi nhánh dùng mã do chi nhánh cấp.
- Hệ thống hiển thị email đã che bớt và gửi mã đến địa chỉ trong hồ sơ. Nếu hồ sơ chưa có email, nhân viên xác nhận địa chỉ ở mục **Cổng bệnh nhân**. Sau khi người dùng nhập đúng mã 12 ký tự, hệ thống lưu địa chỉ đó. Mã có hiệu lực 15 phút, chỉ dùng một lần và có thể yêu cầu gửi lại sau 60 giây.
- **Bỏ qua** chỉ dành cho hồ sơ mẫu chưa có email. Khi chạy API ở chế độ Development, đặt `PatientPortal__DemoPatientIds` trong `.env` cục bộ thành danh sách UUID hồ sơ thử phân cách bằng dấu phẩy. Mặc định danh sách trống. API bỏ qua cấu hình này ngoài Development. Không đưa ID bệnh nhân thật vào danh sách.

### Mở hồ sơ bằng mã tại quầy

1. Nhân viên có quyền `patients.portal.manage` mở **Bệnh nhân → hồ sơ → Cổng bệnh nhân** ở đúng chi nhánh. Sau khi xác minh danh tính, cấp mã và trao trực tiếp cho bệnh nhân.
2. Bệnh nhân mở liên kết hoặc dán mã ở `/portal/activate`. Mã dùng một lần trong 15 phút. Phiên kéo dài 7 ngày hoặc đến khi đăng xuất, được cấp mã mới hay bị thu hồi quyền. Thao tác cấp và thu hồi ghi nhật ký quản trị.
3. Tại `/portal/dashboard`, bệnh nhân xem lịch hẹn và toa thuốc đã phát hành hoặc đã cấp. Đặt lịch theo khung 30 phút trong 60 ngày tới và theo giờ Việt Nam. Lễ tân xác nhận yêu cầu ở màn hình lịch hẹn hiện có. Nhân viên bấm Xác minh hồ sơ trên trang bệnh nhân để cấp mã.

Next.js giữ mã phiên trong cookie HttpOnly riêng. ASP.NET xác thực từng yêu cầu với MongoDB và giới hạn dữ liệu theo đúng hồ sơ cùng chi nhánh được cấp.

### Nhận mã liên kết hồ sơ qua Gmail

1. Trong `.env` ở thư mục gốc, đặt `PortalGmail__Address` là địa chỉ Gmail gửi thư của phòng khám và `PortalGmail__AppPassword` là [mật khẩu ứng dụng Google](https://support.google.com/accounts/answer/185833?hl=vi). Giữ mật khẩu ở máy chủ. Khởi động lại API sau khi thay đổi cấu hình. Máy chủ cần kết nối được với `smtp.gmail.com` qua cổng 587 với STARTTLS.
2. Bệnh nhân đăng ký tại `/portal/register` bằng email và mật khẩu. Nhân viên có quyền quản lý cổng bệnh nhân xác minh danh tính và địa chỉ email, mở **Bệnh nhân → hồ sơ → Cổng bệnh nhân**, nhập đúng email đăng nhập và chọn **Xác nhận email**. Việc này thay thế mã cũ. Chỉ xác nhận một hồ sơ cho mỗi email tại một thời điểm.
3. Trong 24 giờ sau khi xác nhận, bệnh nhân đăng nhập bằng email và mật khẩu, mở **Sổ khám**, nhập lại email và bấm **Lấy mã**. Dán mã 12 ký tự từ thư vào ô **Mã kích hoạt** rồi chọn **Liên kết hồ sơ**. Mã dùng một lần trong 15 phút. Có thể gửi lại sau 60 giây và chỉ mã mới nhất còn hiệu lực.
4. Nếu chưa cấu hình Gmail, dùng mã 64 ký tự cấp trực tiếp. Cấp mã trực tiếp hoặc thu hồi quyền sẽ hủy quyền lấy mã qua email. Sau khi liên kết thành công, bệnh nhân đăng nhập lại bằng tài khoản đã liên kết.

### Bật đăng nhập bằng Google

1. Tạo OAuth client loại **Web application**, cấu hình màn hình đồng ý và thêm origin của Next.js vào **Authorized JavaScript origins**. Khi phát triển, thêm `http://localhost` và `http://localhost:3000`. Khi triển khai, thêm origin HTTPS thực tế. [Cấu hình OAuth cho Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
2. Đặt client ID vào `PatientGoogle__ClientId` khi chạy API trực tiếp, hoặc `PATIENT_GOOGLE_CLIENT_ID` khi dùng Docker Compose. Next.js lấy cấu hình từ ASP.NET lúc chạy. Để trống nếu phòng khám dùng mã kích hoạt.
3. Khi nhận mã, bệnh nhân chọn **Mở hồ sơ và liên kết Google**. Sau khi xác nhận Google trong 10 phút, lần sau có thể dùng nút Google trên `/portal/login`. Mỗi tài khoản Google liên kết với một hồ sơ. Cấp mã mới hoặc thu hồi quyền sẽ xóa liên kết và phiên trước đó.

ASP.NET dùng định danh `sub` đã được xác thực để tìm hồ sơ được liên kết. Mỗi yêu cầu Google dùng một mã xác thực ngẫu nhiên có hiệu lực 5 phút và chỉ dùng một lần. [Xác thực ID token ở máy chủ](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)

## Chứng từ kho

Mở **Kho vật tư → Chứng từ kho**. Mỗi phiếu lưu mã, chi nhánh, người ghi, các lô và đơn giá tại thời điểm thao tác. Giao dịch kho dẫn chiếu về mã phiếu.

- **Nhập kho** có thể chọn nhà cung cấp đang hoạt động và ghi số chứng từ bên bán. Sửa tên hoặc ngừng dùng nhà cung cấp vẫn giữ nguyên thông tin trên phiếu cũ.
- **Xuất kho** dùng FEFO cho thủ thuật. Khi xuất hủy, chọn lô cụ thể, kể cả lô đã hết hạn.
- **Kiểm kê** ghi số tồn lúc mở lô và số thực đếm. Nếu tồn đã thay đổi, tải lại lô rồi kiểm tra số đếm trước khi ghi.
- **Điều chuyển** yêu cầu kho nhận có mã vật tư và đơn vị tính tương ứng. Xuất đi trừ tồn nguồn theo FEFO. Chi nhánh nhận xác nhận hàng đến để nhập tồn, hoặc chi nhánh gửi hủy và hoàn vào lô gốc khi phiếu đang trên đường.

API nằm dưới `/api/v1/inventory/suppliers` và `/api/v1/inventory/documents`. Các quyền `inventory.read`, `inventory.import`, `inventory.export` và `inventory.adjust` kiểm soát từng thao tác theo chi nhánh. Việc ghi phiếu và thay đổi kho dùng cùng giao dịch MongoDB.

## Ghi nhận hoàn tiền

Trong chi tiết hóa đơn, người có quyền `invoices.refund` chọn giao dịch gốc và mở **Ghi nhận hoàn tiền** sau khi tiền đã trả. Tiền mặt, chuyển khoản và thẻ hỗ trợ hoàn một phần hoặc toàn phần. Với chuyển khoản và thẻ, điền mã tham chiếu khoản đã hoàn từ bên xử lý giao dịch.

API `POST /api/v1/invoices/{id}/payments/{paymentId}/refund` lưu bút toán âm và nhật ký trong cùng giao dịch MongoDB. Lịch sử giữ cả giao dịch thu gốc và khoản hoàn. Tiền ròng và số dư phải thu của hóa đơn được tính lại. Báo cáo và chốt ca tính khoản hoàn vào thời điểm ghi nhận. Giao dịch bảo hiểm tiếp tục theo luồng hồ sơ bảo hiểm.
