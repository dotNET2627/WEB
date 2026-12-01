# Cấu trúc dự án DentalManagement

## 1. Mục tiêu kiến trúc

DentalManagement là hệ thống quản lý phòng khám nha khoa với:

- Backend ASP.NET Core trên .NET 10.
- MongoDB là database nghiệp vụ duy nhất.
- Frontend Next.js App Router độc lập.
- Clean Architecture để logic nghiệp vụ không phụ thuộc ASP.NET Core, MongoDB hoặc giao diện.

Luồng phụ thuộc và dữ liệu:

```text
Next.js (frontend)
        │ HTTPS / JSON
        ▼
ASP.NET Core API
        ▼
Application (use cases)
        ├──► Domain (quy tắc nghiệp vụ)
        └──► Repository port → Infrastructure → MongoDB
```

Mũi tên dependency trong source code đi vào trong:

```text
Api ───────────────► Application ───► Domain
 │                         ▲             ▲
 └────► Infrastructure ────┴─────────────┘
```

`Domain` không được tham chiếu `Infrastructure`, `Api`, MongoDB Driver hoặc Next.js.

## 2. Cây thư mục

```text
DentalManagement.sln
src/
  DentalManagement.Domain/
  DentalManagement.Application/
  DentalManagement.Infrastructure/
  DentalManagement.Api/
tests/
  DentalManagement.Domain.Tests/
  DentalManagement.Application.Tests/
  DentalManagement.Infrastructure.Tests/
  DentalManagement.Api.Tests/
frontend/
  src/
    app/
    components/
    features/
    lib/
    services/
    types/
docs/
  PROJECT_STRUCTURE.md
```

Tài liệu di trú và schema MongoDB tham khảo nằm ở [DATABASE_MIGRATION_SQL_TO_MONGODB.md](DATABASE_MIGRATION_SQL_TO_MONGODB.md) và `docs/reference/`. Ứng dụng tạo index nghiệp vụ qua Infrastructure khi khởi động.

## 3. Backend Clean Architecture

### DentalManagement.Domain

Đây là lõi của hệ thống. Project này có entity, aggregate root, enum, value object, domain event và quy tắc nghiệp vụ.

Các module đã có thư mục nền tảng:

```text
Identity       Clinics        Patients       Appointments
Treatments     Catalog        Inventory      Prescriptions
Billing        Insurance      Auditing
```

Ví dụ `Patient`, `Appointment`, `Invoice` và `InventoryBatch` minh họa cách entity bảo vệ trạng thái của chính nó. Ví dụ thanh toán hóa đơn chỉ đi qua `Invoice.RegisterPayment`, không cho controller tự đổi tổng tiền hoặc trạng thái.

Không đặt `[BsonId]`, `IMongoCollection`, `HttpContext`, DTO request/response hoặc mã query vào Domain.

### DentalManagement.Application

Project này định nghĩa **use case** của hệ thống. Mỗi use case đặt theo feature, chẳng hạn:

```text
Patients/PatientsService.cs
Appointments/CreateAppointment/
Prescriptions/PrescriptionService.cs
Administration/StaffAdministration.cs
Reports/OperationsOverview.cs
```

Các abstraction quan trọng:

| Abstraction | Mục đích |
| --- | --- |
| `IPatientRepository` | Lưu và đọc aggregate bệnh nhân |
| `IAppointmentRepository` | Kiểm tra trùng lịch và lưu lịch hẹn |
| `IInvoiceRepository` | Lưu hóa đơn và thanh toán |
| `IPrescriptionRepository` | Tra cứu đơn theo bệnh nhân và chi nhánh |
| `IAuditRepository` | Ghi và truy vấn nhật ký quản trị |
| `ITransactionRunner` | Bọc use case nhiều document trong transaction |
| `ICurrentUser` | Lấy người dùng/phòng khám từ request |
| `IClock` | Cung cấp thời gian để test được |
| `IFileStorage` | Trừu tượng hóa nơi lưu ảnh y tế |

Handler không được biết `MongoDatabaseContext` hay `IMongoCollection`. Nó chỉ gọi interface do Application định nghĩa.

### DentalManagement.Infrastructure

Infrastructure chứa implementation kỹ thuật:

```text
Persistence/
  Documents/      MongoDB document và BSON attributes
  Mappings/       Chuyển Domain entity ↔ Mongo document
  Repositories/   Triển khai repository bằng MongoDB Driver
  Indexes/        Tạo index idempotent
Transactions/     MongoDB transaction runner
Storage/          Lưu nội dung tệp y tế vào thư mục hoặc volume cấu hình
```

`MongoDatabaseContext` là điểm duy nhất truy cập collection. `MongoSerializationConfiguration` bắt buộc GUID dùng BSON UUID subtype 4 (`GuidRepresentation.Standard`). API vẫn trả GUID dạng chuỗi JSON.

MongoDB không có foreign key, vì vậy các rule như bác sĩ thuộc phòng khám, bệnh nhân tồn tại, không trùng lịch hoặc đủ tồn kho phải được kiểm tra trong Application/Domain.

### DentalManagement.Api

API là composition root và presentation layer:

- `Program.cs`: khởi động ứng dụng.
- `Extensions`: đăng ký service, pipeline, route group.
- `Contracts`: request/response API, không trả Domain entity trực tiếp.
- `Endpoints`: endpoint theo module, ví dụ `/api/v1/patients`.
- `Middleware`: chuẩn hóa lỗi về `ProblemDetails`.

API nghiệp vụ dùng tiền tố `/api/v1`. `/health/live` kiểm tra tiến trình. `/health` kiểm tra MongoDB primary và Redis.

`Frontend:Origin` cấu hình CORS cho Next.js. Nhân viên dùng access JWT và refresh token trong cookie HttpOnly. API kiểm tra trạng thái tài khoản, phiên và quyền theo chi nhánh trước khi xử lý yêu cầu.

## 4. MongoDB document design

Không ánh xạ 34 bảng SQL thành 34 collection. Collection được tổ chức theo aggregate và tốc độ tăng dữ liệu:

| Collection | Nội dung |
| --- | --- |
| `users`, `roles` | Tài khoản, role assignment theo phòng khám, quyền của role |
| `clinics`, `doctors` | Phòng khám và hồ sơ bác sĩ |
| `patients` | Bệnh nhân, tiền sử bệnh, bảo hiểm, sơ đồ răng được nhúng |
| `patientPortalAccounts` | Tài khoản Google hoặc Microsoft, phiên và hạn phiên, lưu định danh và mã phiên đã băm |
| `patientPortalAccess` | Mã kích hoạt và liên kết Google, Microsoft hoặc OTP theo hồ sơ và chi nhánh, lưu giá trị băm |
| `patientPortalGoogleChallenges` | Nonce xác thực Google và Microsoft đã băm theo nhà cung cấp, dùng một lần, có index TTL |
| `patientOtpChallenges` | Yêu cầu OTP, thời hạn, giới hạn gửi và số lần đoán. MongoDB dùng TTL để dọn các yêu cầu cũ |
| `appointments` | Lịch hẹn và snapshot dịch vụ dự kiến |
| `treatmentPlans`, `treatmentSteps` | Phác đồ và hạng mục điều trị |
| `services`, `discountPromos` | Danh mục dịch vụ và khuyến mãi |
| `medicalImages` | Metadata ảnh; file nằm ở `IFileStorage` |
| `inventoryItems`, `inventoryBatches`, `inventoryTransactions` | Vật tư, lô FEFO và lịch sử nhập/xuất |
| `suppliers`, `stockDocuments` | Danh bạ nhà cung cấp theo chi nhánh và phiếu nhập/xuất, kiểm kê, điều chuyển có dòng chứng từ nhúng |
| `prescriptions` | Đơn thuốc và chi tiết đơn nhúng |
| `invoices` | Dòng hóa đơn và payment entries nhúng |
| `bankTransferReceipts` | Giao dịch ghi Có, mã tham chiếu, trạng thái đối soát và liên kết tới hóa đơn cùng khoản thu |
| `insuranceClaims` | Hồ sơ yêu cầu bảo hiểm |
| `auditLogs` | Nhật ký append-only |

Index ban đầu:

- `patients`: unique `clinicId + patientCode` khi có patient code.
- `appointments`: `clinicId + doctorId + startsAt` để tìm lịch.
- `inventoryBatches`: `clinicId + inventoryItemId + expirationDate` để xuất FEFO.
- `users`, `roles`: unique trên email và tên vai trò.
- `prescriptions`: tra cứu theo chi nhánh, bệnh nhân và ngày tạo.
- `auditLogs`: tra cứu theo thời gian và người thực hiện.

Với kho, thanh toán hoặc nghiệp vụ thay đổi nhiều collection, dùng `ITransactionRunner`. MongoDB phải chạy replica set hoặc MongoDB Atlas để transaction nhiều document hoạt động.

## 5. Frontend Next.js

Frontend nằm hoàn toàn trong `frontend/` và không tham chiếu trực tiếp MongoDB.

```text
frontend/src/
  app/             Route, layout, page của App Router
  components/      Component dùng lại: sidebar, header, UI primitives
  features/        UI/state/form chuyên biệt theo nghiệp vụ
  lib/             API client, environment, utility
  services/        Lời gọi REST theo resource
  types/           TypeScript DTO và kiểu dùng chung
```

Route groups:

| URL | Chức năng |
| --- | --- |
| `/login` | Đăng nhập nhân viên |
| `/dashboard` | Tổng quan phòng khám |
| `/doctor/workspace` | Bàn khám của bác sĩ được phân công |
| `/patients` | Bệnh nhân |
| `/portal/activate`, `/portal/dashboard` | Kích hoạt từ mã của phòng khám, xem lịch hẹn và toa thuốc, đặt lịch khám |
| `/appointments` | Lịch hẹn |
| `/treatment-plans` | Phác đồ điều trị |
| `/prescriptions` | Đơn thuốc và cấp phát FEFO |
| `/inventory` | Kho vật tư |
| `/inventory/documents` | Chứng từ kho, kiểm kê, điều chuyển và nhà cung cấp |
| `/invoices` | Hóa đơn và thanh toán |
| `/invoices/reconciliation` | Kiểm tra VietQR và xử lý giao dịch cần đối soát |
| `/insurance` | Bảo hiểm |
| `/settings` | Thiết lập cá nhân và đổi mật khẩu |
| `/admin/dashboard` | Báo cáo toàn chuỗi cho SuperAdmin |
| `/admin/users`, `/admin/roles`, `/admin/audit-logs` | Tài khoản, vai trò và nhật ký quản trị |

### Cổng bệnh nhân

- `PatientPortal` trong Application kiểm tra quyền theo hồ sơ và chi nhánh, cấp phiên và tìm lịch trống. Yêu cầu đặt lịch đi qua cùng use case và ràng buộc trùng lịch với lịch hẹn của quầy tiếp đón.
- `PatientPortalEndpoints` trong API phục vụ bệnh nhân tại `/api/v1/portal` và thao tác cấp, thu hồi quyền của nhân viên tại `/api/v1/patients/{id}/portal-access`.
- `frontend/src/app/api/portal` chuyển tiếp các yêu cầu từ trình duyệt, giữ token trong cookie HttpOnly và gửi tới ASP.NET. `frontend/src/features/portal` cung cấp giao diện đặt lịch và kiểu dữ liệu hiển thị.
- Bệnh nhân đăng ký hoặc đăng nhập qua Google hay Microsoft cá nhân. Mã do phòng khám cấp liên kết tài khoản với hồ sơ đã xác minh. [Hướng dẫn cấu hình đăng nhập](PATIENT_SOCIAL_SIGN_IN.md)
- `PatientOtp` xử lý liên kết số điện thoại và đăng nhập bằng OTP. `PatientOtpDeliveryWorker` gửi yêu cầu đang chờ tới bộ chuyển tiếp SMS. Worker chuẩn bị số nhận từ hồ sơ đang có quyền và gửi ra ngoài giao dịch MongoDB. [Cấu hình OTP SMS](PATIENT_OTP.md)

`app/(dashboard)/layout.tsx` đặt sidebar/header dùng chung. Route group nằm trong ngoặc nên không xuất hiện trong URL.

`ApiClient` gọi trực tiếp REST API bằng `fetch`, luôn dùng `credentials: "include"` và không lưu token trong `localStorage`. `NEXT_PUBLIC_API_BASE_URL` chỉ chứa URL công khai của API; không đặt connection string, JWT secret hay API key trong biến có tiền tố `NEXT_PUBLIC_`.

## 6. Package và project reference

Xem dependency đang dùng trong từng `.csproj` và `frontend/package.json`. Dùng `dotnet list DentalManagement.sln package` để xem package đã khai báo.

### .NET project references

```text
Application    → Domain
Infrastructure → Application, Domain
Api            → Application, Infrastructure
Domain.Tests   → Domain
Application.Tests → Application, Domain
Infrastructure.Tests → Infrastructure
Api.Tests      → Api
```

Trong Rider, mở `DentalManagement.sln` rồi chuyển cửa sổ Explorer sang Solution. `dotnet sln DentalManagement.sln list` liệt kê project có trong solution. Khi cần thay đổi reference, nhấp phải project sử dụng dependency, chọn **Add → Add Reference** và chọn project được tham chiếu.

## 7. Cấu hình và chạy local

1. Bật MongoDB replica set có primary và Redis. Cấu hình Development kết nối Redis tại `127.0.0.1:6379` theo mặc định.
2. Đặt `MongoDb__ConnectionString` và `MongoDb__DatabaseName` cho MongoDB đang chạy. Đặt `Redis__ConnectionString` nếu Redis dùng địa chỉ khác hoặc yêu cầu mật khẩu. Các biến này có thể đặt trong `.env` ở thư mục gốc dự án. Cấu hình khóa ký JWT và origin giao diện qua biến môi trường hoặc User Secrets.
3. Chạy `dotnet restore DentalManagement.sln` rồi chạy `dotnet run --project src/DentalManagement.Api --launch-profile http`. Trong Rider, chọn profile `http` của `DentalManagement.Api`. Kiểm tra `http://localhost:5260/health/live` để xác nhận API đã khởi động và `http://localhost:5260/health` để xác nhận MongoDB và Redis sẵn sàng.
4. Copy `frontend/.env.example` thành `frontend/.env.local` và trỏ `NEXT_PUBLIC_API_BASE_URL` tới địa chỉ API.
5. Chạy `npm.cmd ci` và `npm.cmd run dev` trong thư mục `frontend` trên Windows.
6. Mở `http://localhost:3000`. Dùng `/login` cho nhân viên và `/admin/login` cho SuperAdmin.

Nếu build báo `MSB3027` hoặc `MSB3021` và log ghi DLL đang bị khóa bởi `DentalManagement.Api`, hãy dừng phiên API cũ bằng `Ctrl+C` trong terminal hoặc nút **Stop** trong Rider. Giữ một phiên API local và chạy lại lệnh ở bước 3.

### Chạy, dừng và khởi động lại cả dự án trên Windows

Từ thư mục gốc `D:\Khanh\.Net`, chạy `.\dev.cmd`. Lệnh này dừng các phiên backend/frontend cũ có đường dẫn thực thi thuộc dự án, sau đó chạy lại API và Next.js. Khi cổng 3000 đang bận, frontend chọn cổng trống kế tiếp và in URL trong terminal.

Bấm `Ctrl+C` tại terminal đang chạy để dừng cả hai ứng dụng và các tiến trình con. Có thể dừng từ terminal khác bằng `.\dev.cmd stop`, hoặc chạy `.\dev.cmd` lần nữa để khởi động lại. Bộ dừng đối chiếu đường dẫn dự án và thời điểm tạo tiến trình trước khi kết thúc PID.

Khi chỉ làm frontend, `npm.cmd --prefix frontend run dev` cũng dừng cây tiến trình Next.js khi nhận `Ctrl+C`. Backend chạy bằng `dotnet run` hoặc Rider dùng thao tác dừng tương ứng của terminal hoặc IDE.

### Cổng frontend khi chạy local

Chạy `npm.cmd --prefix frontend run dev` từ thư mục gốc. Bộ khởi động thử cổng 3000 rồi chọn cổng trống kế tiếp nếu có tiến trình đang sử dụng. Địa chỉ thực tế được in trong terminal, ví dụ `http://localhost:3002`. Có thể chọn cổng bắt đầu bằng `npm.cmd --prefix frontend run dev -- --port 3100`.

Mỗi cổng dùng cache và cấu hình TypeScript riêng trong `frontend/.next-dev`. Origin cổng bệnh nhân được đặt theo cổng đang chạy. Backend Development cho phép CORS từ localhost trên các cổng local. Khi dùng Google hoặc Microsoft, thêm địa chỉ local hoặc callback của cổng mới vào cấu hình OAuth của nhà cung cấp.

### Backend local

API đọc `MongoDb__ConnectionString` từ môi trường hoặc tệp `.env`. Chuỗi kết nối cần khớp chế độ xác thực của MongoDB đang dùng. Máy hiện tại dùng replica set tại `127.0.0.1:27018` và đã kiểm tra đọc được dữ liệu DentalManagement bằng kết nối local trực tiếp.

Trong Development, khóa Data Protection nằm tại `src/DentalManagement.Api/obj/DataProtection` để tránh lỗi giải mã khóa Windows cũ. Khóa local được lưu dạng chưa mã hóa trong thư mục build đã được Git bỏ qua. Giữ thư mục này riêng tư như các cấu hình phát triển.

Chạy `dotnet run --project src/DentalManagement.Api --launch-profile http`. Kiểm tra `http://localhost:5260/health/live` và `http://localhost:5260/health` sau khi terminal báo API đã lắng nghe. Khi API đang chạy trong Rider hoặc terminal khác, dừng phiên đó trước khi build và chạy lại.

## 8. Kiểm thử nên có

- Domain: chuyển trạng thái lịch hẹn, thanh toán hóa đơn, đủ tồn kho.
- Application: handler với fake/mock repository, kiểm tra permission và validation.
- Infrastructure: BSON GUID mapping, index và MongoDB transaction.
- API: health check, ProblemDetails, authorization và endpoint contract.
- Frontend: typecheck/lint, component dashboard và API client error handling.

## 9. Tình trạng nghiệp vụ và vận hành

Xem bảng tình trạng theo phân hệ trong [README.md](../README.md). Các bước lưu archive MongoDB, sao lưu tệp y tế và khôi phục trên môi trường riêng nằm ở [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md).

## 10. Tài liệu tham khảo

- [Microsoft: Common web application architectures và Clean Architecture](https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures)
- [MongoDB .NET/C# Driver: GUID serialization](https://www.mongodb.com/docs/drivers/csharp/current/serialization/guids/)
- [Next.js: App Router](https://nextjs.org/docs/app)
- [Next.js: Environment Variables](https://nextjs.org/docs/pages/guides/environment-variables)


## File local và thư viện

Git bỏ qua cache `.next-dev`, file debug, bản sao `*.env` và `infra/mongo/keyfile`. Mẫu `.env.example`, mã nguồn và `package-lock.json` được lưu trong repository. Các file môi trường và keyfile từng commit vẫn tồn tại trong lịch sử Git, cần thay thông tin bí mật nếu đã chia sẻ.

Khi clone mới để chạy MongoDB bằng Docker, tạo keyfile local trước khi khởi động theo hướng dẫn ở `docs/PRODUCTION_DEPLOYMENT.md`. Thư mục local `infra/mongo` cần tồn tại. Máy đang có replica set cần dùng keyfile tương ứng của chính replica set đó.

Các gói .NET được cập nhật trong cùng major đang dùng, riêng các gói Microsoft giữ dòng 10.x phù hợp net10.0. Frontend đồng bộ Next.js và eslint-config-next 16.x, React 19.x, Tailwind 4.x, ESLint 9.x và TypeScript 5.x. Cài lại frontend bằng `npm.cmd --prefix frontend ci` để sử dụng đúng phiên bản trong lockfile.

Hai quy tắc lint `react-hooks/set-state-in-effect` và `react-hooks/preserve-manual-memoization` được giữ ở mức cảnh báo cho mã React hiện tại. Cấu hình ứng dụng chưa bật React Compiler.
