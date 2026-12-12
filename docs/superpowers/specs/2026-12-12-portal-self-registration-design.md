# Thiết kế: Bệnh nhân tự đăng ký và tạo hồ sơ trên cổng

- **Ngày:** 2026-12-12
- **Trạng thái:** Chờ duyệt
- **Phạm vi:** Backend .NET (API + Application), frontend Next.js, test, tài liệu

## 1. Mục tiêu và lý do

Bệnh nhân thật phải tự đăng ký tài khoản cổng bệnh nhân (email hoặc Google) và **dùng được cổng ngay**, không phải chờ phòng khám cấp mã kích hoạt. Hiện tại, sau khi đăng nhập, tài khoản chưa liên kết hồ sơ bị chặn ở màn hình "Chưa liên kết hồ sơ" và mọi API dữ liệu trả `403 portal.record_required` cho đến khi nhập mã 64 ký tự do nhân viên cấp.

Mô hình dữ liệu đã chuẩn bị sẵn cho luồng này:

- `PatientSource.Portal` và `PatientVerificationStatus.Pending` đã tồn tại.
- Hồ sơ `Pending` không có mã bệnh nhân; nhân viên xác minh qua `POST /api/v1/patients/{id}/verify` để sinh mã `BN-xxxxxx`.
- `patientAccountLinks` là nguồn liên kết tài khoản ↔ hồ sơ.
- `GLOBAL_PATIENT_MODEL.md` đã quy định: portal tạo hồ sơ `Pending`, **không auto-link** khi trùng SĐT + ngày sinh, merge do nhân viên xử lý ở giai đoạn sau.

## 2. Mục tiêu, phi mục tiêu, chống mục tiêu

### Mục tiêu

1. Sau khi đăng ký/đăng nhập, nếu tài khoản chưa có hồ sơ, người dùng thấy bước **tạo hồ sơ** ngay trong cổng (không phải mã kích hoạt).
2. Hồ sơ tự tạo là `Pending`, gắn membership chi nhánh và liên kết `Self` với tài khoản; bệnh nhân đặt lịch và xem sổ khám (trống) ngay.
3. Nhân viên xác minh hồ sơ `Pending` trên giao diện để cấp mã bệnh nhân.
4. Luồng mã kích hoạt hiện tại vẫn hoạt động cho bệnh nhân đã có hồ sơ tại phòng khám.
5. Không thay đổi cơ chế đăng nhập (email/mật khẩu, Google) và không làm yếu bảo mật tài khoản.

### Phi mục tiêu

- Merge hồ sơ trùng (roadmap Phase 5).
- Xác thực email/SMS/OTP mới.
- Tự động liên kết hồ sơ đã tồn tại theo SĐT/ngày sinh.
- Bộ chuyển đổi nhiều hồ sơ trên giao diện (đã có API, chưa làm UI mới).
- Migration dữ liệu: không cần, vì schema hiện tại đã hỗ trợ `Pending`.

### Chống mục tiêu (làm sai dù chạy được)

- Bất kỳ tài khoản tự đăng ký nào đọc được dữ liệu bệnh án của người khác.
- Hồ sơ `Pending` bị cấp mã bệnh nhân khi chưa xác minh.
- Bỏ mã kích hoạt khỏi luồng bệnh nhân cũ khiến họ mất đường liên kết hồ sơ đã có.
- Tạo hồ sơ trùng hàng loạt do double-submit hoặc spam không kiểm soát.

## 3. Ràng buộc

- `Patient` verified bắt buộc có `PatientCode`; `Pending` bắt buộc không có. Domain đã cưỡng chế.
- Ghi `Patient` + `PatientAccountLink` phải nằm trong một MongoDB transaction.
- Một tài khoản có thể liên kết nhiều hồ sơ ở nhiều chi nhánh; giai đoạn này onboarding chỉ chạy khi tài khoản **chưa có liên kết nào**.
- Frontend dùng Next.js 16.4.6 (bản có thay đổi API). Trước khi sửa code, đọc tài liệu trong `frontend/node_modules/next/dist/docs/` theo `frontend/AGENTS.md`.
- Giữ nguyên rate limiter `auth-login` và `portal-access`, cookie `dental_patient_session` HttpOnly, kiểm tra same-origin ở các route proxy.
- Không commit/push khi chưa được người dùng duyệt.

## 4. Các hướng đã cân nhắc

| Hướng | Mô tả | Đánh đổi |
|---|---|---|
| **A (chọn)** | Onboarding sau đăng nhập: tài khoản chưa có hồ sơ thấy form tạo hồ sơ (chi nhánh, SĐT, ngày sinh, consent). Backend tạo `Patient` Pending + membership + link. | Khớp mô hình sẵn có; xử lý cả tài khoản cũ; giữ đường mã kích hoạt. Có thể sinh hồ sơ trùng người (merge sau). |
| B | Gộp vào form đăng ký: thêm chi nhánh/SĐT/ngày sinh/consent ngay khi đăng ký. | Ít bước cho người mới nhưng form dài, rollback phức tạp, tài khoản cũ vẫn cần onboarding riêng. |
| C | Chỉ tạo hồ sơ ở lần đặt lịch đầu tiên. | Không tạo hồ sơ rỗng sớm nhưng phải mở doctors/availability trước khi có hồ sơ → sửa nhiều API và luồng phức tạp nhất. |

Hướng A được chọn vì tận dụng đúng `Portal/Pending/verify` đã có, không phá vỡ luồng mã kích hoạt, và không đụng vào cách ly dữ liệu theo chi nhánh.

## 5. Luồng người dùng (hướng A)

1. Bệnh nhân đăng ký hoặc đăng nhập như hiện tại.
2. Dashboard gọi `GET /api/v1/portal/auth/account`. Nếu `hasLinkedRecord = false`, hiển thị form **Tạo hồ sơ tại phòng khám** thay cho màn hình mã kích hoạt.
3. Form gồm:
   - Chi nhánh: select các chi nhánh đang hoạt động; nếu chỉ có một chi nhánh, hiển thị tên cố định và gửi ngầm `clinicId`.
   - Họ và tên (bắt buộc, tối đa 200 ký tự).
   - Số điện thoại (bắt buộc, chuẩn hoá bằng `MobilePhone.Normalize`).
   - Ngày sinh (không bắt buộc, không được ở tương lai).
   - Checkbox đồng ý lưu thông tin cá nhân (bắt buộc).
4. Gửi `POST /api/v1/portal/auth/profile` kèm `Authorization: Portal <session token>`.
5. Backend tạo trong một transaction:
   - `Patient` với `Source = Portal`, `VerificationStatus = Pending`, không có `PatientCode`.
   - Membership chi nhánh qua `AddClinic`.
   - `PatientAccountLink` quan hệ `Self`, lưu consent.
   - Audit `portal.profile_created`.
6. Dashboard tải lại trạng thái tài khoản → resolver trả `Authenticated`; bệnh nhân vào sổ khám, thấy badge **Chưa xác minh**, đặt lịch được, sổ khám/toa thuốc trống.
7. Khi bệnh nhân đến phòng khám, nhân viên bấm **Xác minh hồ sơ** trên trang chi tiết bệnh nhân. API hiện có sinh mã `BN-xxxxxx`.
8. Bệnh nhân đã có hồ sơ cũ dùng liên kết **"Liên kết hồ sơ bằng mã"** trên form onboarding (hoặc `/portal/account`) như trước.

## 6. Thiết kế dữ liệu

### 6.1 Patient

| Trường | Giá trị khi tự tạo hồ sơ |
|---|---|
| `id` | `Guid.NewGuid()` |
| `source` | `Portal` |
| `verificationStatus` | `Pending` |
| `patientCode` | `null` (bắt buộc theo domain) |
| `fullName` | Tên bệnh nhân nhập, trim, 1–200 ký tự |
| `phoneNumber` | Chuỗi hiển thị đã trim (tối đa 40 ký tự) |
| `phoneNormalized` | `MobilePhone.Normalize(phoneNumber)`, lưu qua repository hiện có |
| `dateOfBirth` | Có thể null |
| `clinics[]` | Một membership `{ clinicId, legacyPatientCode: null, firstVisitAt: null, addedAt: now }` |
| `verifiedAt`, `verifiedBy` | null |
| `isDeleted` | false |

Không thêm index hay migration. `MongoPatientRepository.AddAsync` đã map đầy đủ các trường này.

### 6.2 PatientAccountLink

| Trường | Giá trị |
|---|---|
| `accountSubjectHash` | Từ account session (email hash hoặc Google hash) |
| `provider` | `Email` hoặc `Google` |
| `patientId`, `clinicId` | Hồ sơ vừa tạo |
| `relationship` | `Self` |
| `consentVersion` | `"portal-onboarding-v1"` |
| `consentAt` | `now` |
| `createdAt` | `now` |
| `createdBy` | null (bệnh nhân tự tạo) |
| `verifiedAt`, `verifiedBy`, `lastUsedAt` | null |

Không đổi unique index `(accountSubjectHash, patientId)`.

### 6.3 Consent

- Checkbox bắt buộc ở UI; server từ chối nếu `consent != true`.
- Nội dung đề xuất: "Tôi đồng ý để phòng khám lưu thông tin cá nhân nhằm tạo hồ sơ và liên hệ về lịch hẹn."
- Version lưu trong link để sau này đối chiếu; không cần bảng consent riêng ở giai đoạn này.

## 7. API contract

### 7.1 `GET /api/v1/portal/clinics` (mới)

- Không yêu cầu session (danh sách chi nhánh công khai).
- Trả `200`:
  ```json
  [{ "id": "guid", "name": "Nha khoa ..." }]
  ```
- Chỉ chi nhánh `IsActive = true`, sắp xếp theo tên.
- `Cache-Control: no-store`.
- Dùng `IClinicRepository.GetAllAsync(activeOnly: true)`.

### 7.2 `POST /api/v1/portal/auth/profile` (mới)

- Yêu cầu `Authorization: Portal <session token>`; xác thực bằng `PatientPortalAccess.AuthenticateAccountAsync`.
- Body:
  ```json
  {
    "clinicId": "guid",
    "fullName": "Nguyễn Văn A",
    "phoneNumber": "0901234567",
    "dateOfBirth": "1990-01-01",
    "consent": true
  }
  ```
- `dateOfBirth` có thể null/không gửi.
- Thành công: `204 No Content`.
- Lỗi:
  | Điều kiện | Status | Title |
  |---|---|---|
  | Không có/không hợp lệ session | 401 | (mặc định) |
  | Thiếu tên, SĐT sai, ngày sinh tương lai, thiếu consent | 400 | `portal.invalid_profile` |
  | Chi nhánh không tồn tại/không hoạt động | 400 | `portal.clinic_unavailable` |
  | Tài khoản đã có liên kết hồ sơ | 409 | `portal.profile_exists` |
- Rate limit `portal-access`.
- `Cache-Control: no-store`.

### 7.3 `GET /api/v1/portal/auth/account` (mở rộng)

- Giữ nguyên `hasLinkedRecord`, `profileRequired`, `profiles`.
- Thêm `fullName` (string|null) lấy từ `PatientAccountDocument.FullName` để prefill form onboarding. Cần thêm method vào `IPatientAccountRepository`:
  ```csharp
  Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct);
  ```
  - Mongo: query `PatientAccounts` theo `SubjectHash`, trả `FullName`.
  - Fake trong test trả giá trị cấu hình được.

### 7.4 `GET /api/v1/portal/me` (mở rộng)

- `PortalProfile` thêm `VerificationStatus` (`"Pending"` / `"Verified"`).
- Frontend hiển thị badge "Chưa xác minh" khi `Pending`.
- Không đổi các field cũ.

## 8. Backend

### 8.1 Service mới: `PatientOnboarding`

File đề xuất: `src/DentalManagement.Application/PatientPortal/PatientOnboarding.cs`.

```csharp
public sealed record CreatePortalProfileCommand(
    Guid ClinicId, string? FullName, string? PhoneNumber, DateOnly? DateOfBirth, bool Consent);

public sealed class PatientOnboarding(
    IPatientAccountRepository accounts,
    IPatientAccountLinkRepository links,
    IPatientRepository patients,
    IClinicRepository clinics,
    ITransactionRunner transactions,
    IAuditRepository audit,
    IClock clock)
{
    public const string ConsentVersion = "portal-onboarding-v1";

    public async Task<Result> CreateAsync(
        string? sessionToken, CreatePortalProfileCommand command, string? ip, CancellationToken ct);
}
```

Luồng `CreateAsync`:

1. Xác thực session → `PatientAccountIdentity`; null → `Result.Failure("portal.unauthorized", ...)`.
2. Trim/validate `FullName` (1–200), `PhoneNumber` (`MobilePhone.Normalize` khác null), `DateOfBirth` (`null` hoặc `<= DateOnly.FromDateTime(clock.UtcNow.UtcDateTime)`), `Consent == true`.
3. `clinics.GetByIdAsync(command.ClinicId)` phải tồn tại và `IsActive`.
4. Nếu `links.GetByAccountAsync(account.SubjectHash)` có bất kỳ link nào → `portal.profile_exists`.
5. Trong `transactions.ExecuteAsync`:
   - Tạo `Patient` Pending, `UpdateContact`, `AddClinic`.
   - `patients.AddAsync`.
   - `links.CreateAsync`.
   - `audit.AppendAsync` với operation `portal.profile_created`, entity `patient`, `clinicId`, actor `Guid.Empty` (theo mẫu `LinkAccountAsync`).
6. Trả `Result.Success()`.

**Quan trọng:** Không gọi `FindByPhoneAndDateOfBirthAsync` và không tái sử dụng hồ sơ có sẵn. Đây là quy tắc bảo mật: trùng SĐT/ngày sinh không chứng minh quyền sở hữu hồ sơ.

### 8.2 Endpoint

Trong `PatientPortalEndpoints.MapPatientPortalEndpoints`, đăng ký **trước** `protectedPortal` (vì chưa có patient identity):

```csharp
portal.MapGet("/clinics", async (IClinicRepository clinics, CancellationToken ct) => ...);
portal.MapPost("/auth/profile", async (CreateProfileRequest request, PatientPortalAccess access,
    PatientOnboarding onboarding, HttpContext context, CancellationToken ct) => ...)
    .RequireRateLimiting("portal-access");
```

- DTO request: `sealed record CreateProfileRequest(Guid ClinicId, string? FullName, string? PhoneNumber, DateOnly? DateOfBirth, bool Consent)`.
- Lấy token bằng `SessionToken(context)` (internal helper hiện có).
- Map lỗi: 401 cho `portal.unauthorized`; 409 cho `portal.profile_exists`; còn lại 400.
- Đặt `Cache-Control: no-store`.

### 8.3 DI

Đăng ký `PatientOnboarding` trong `AddApplication()` (scoped).

### 8.4 Rủi ro double-submit

- Nút submit disable khi đang gửi; sau thành công dashboard refetch account.
- Server kiểm tra link trước khi tạo. Hai request đồng thời hiếm có thể tạo hai hồ sơ; chấp nhận ở giai đoạn này (merge Phase 5). Không thêm unique index `(subjectHash, clinicId)` vì sẽ chặn liên kết con/phụ huynh trong cùng chi nhánh.
- Đã bổ sung claim lease 5 phút trong cùng transaction để giảm rủi ro double-submit; chưa có test tích hợp Mongo chạy hai request đồng thời, nên vẫn giữ rủi ro chấp nhận nêu trên.

## 9. Frontend

### 9.1 Proxy routes

- `frontend/src/app/api/portal/profile/route.ts` (mới, POST):
  - `sameOrigin`, đọc cookie `PORTAL_COOKIE`; 401 nếu thiếu.
  - Validate body: `clinicId` là UUID, `fullName` string ≤200, `phoneNumber` string ≤40, `dateOfBirth` string|null, `consent === true`.
  - Forward `POST auth/profile` với body đã chuẩn hoá, trả 204 hoặc lỗi upstream.
- `frontend/src/app/api/portal/[resource]/route.ts`: thêm `"clinics"` vào `queryParams` (GET, không tham số).

### 9.2 Component onboarding

File mới: `frontend/src/features/portal/PortalOnboarding.tsx` (client component).

- Props: `{ fullName?: string | null; onCreated: () => void }`.
- Tải chi nhánh bằng `requestPortal<{ id: string; name: string }[]>("clinics")`.
- Nếu 1 chi nhánh: hiển thị tên, không render select.
- Form fields + validation phía client (bắt buộc tên/SĐT/consent; SĐT dùng pattern tương đương backend; ngày sinh không tương lai).
- Submit: `requestPortal<void>("profile", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({...}) })`.
- Thành công: gọi `onCreated()` để dashboard refetch `account`.
- Lỗi 409: hiển thị "Tài khoản đã có hồ sơ. Tải lại trang để tiếp tục." + link `/portal/account`.
- Link phụ: "Đã có hồ sơ tại phòng khám? Liên kết bằng mã" → `/portal/account`.
- Accessiblity: label rõ, `aria-describedby` cho lỗi, `aria-busy`, giữ pattern UI hiện tại (`ui-field`, `ui-button-primary`).

Nội dung đề xuất:

- Tiêu đề: **Tạo hồ sơ tại phòng khám**
- Mô tả: "Tài khoản của bạn đã sẵn sàng. Chọn chi nhánh và nhập số điện thoại để tạo hồ sơ. Phòng khám sẽ xác minh khi bạn đến lần đầu."
- Nút: **Tạo hồ sơ và vào sổ khám**
- Ghi chú dưới nút: "Phòng khám sẽ cấp mã bệnh nhân sau khi xác minh. Bạn có thể đặt lịch ngay bây giờ."

### 9.3 Dashboard

`frontend/src/app/portal/(dashboard)/dashboard/page.tsx`:

- Thay block `if (!account.data.hasLinkedRecord)` hiện tại (màn hình "Chưa liên kết hồ sơ" + `PortalCodeForm`) bằng:
  ```tsx
  if (!account.data.hasLinkedRecord) {
    return <PortalOnboarding fullName={account.data.fullName} onCreated={() => setAttempt(c => c + 1)} />;
  }
  ```
- Giữ nhánh xử lý lỗi/`Đang mở hồ sơ` hiện có.
- `LinkedPortal` hiển thị badge cạnh tên hồ sơ khi `profile.data.verificationStatus === "Pending"`:
  "Chưa xác minh · phòng khám sẽ xác minh khi bạn đến".

### 9.4 Copy và trang liên quan

- `PortalAuthPage.tsx` (register): đổi mô tả thành "Tạo tài khoản bằng email hoặc tiếp tục với Google. Sau khi đăng ký, bạn tạo hồ sơ tại chi nhánh và có thể đặt lịch ngay."
- `/portal` landing: bước 2 đổi từ "Liên kết hồ sơ" thành "Tạo hồ sơ tại chi nhánh"; phần hỗ trợ giữ hướng dẫn mã cho hồ sơ cũ.
- Không đổi `/portal/activate` và `/portal/account` (vẫn là đường liên kết hồ sơ cũ).
- `frontend/src/types/patient.ts`: thêm `verificationStatus` đã có; chỉ cần dùng.

### 9.5 Nhân viên xác minh

- `frontend/src/services/patient-service.ts`:
  ```ts
  verify: (id: string) => apiClient.post<PatientDetail, undefined>(`/api/v1/patients/${id}/verify`)
  ```
- `frontend/src/app/(dashboard)/patients/[id]/page.tsx`:
  - Trong header, khi `patient.verificationStatus === "Pending"` và `hasPermission("patients.verify")`, hiển thị nút **Xác minh hồ sơ**.
  - Bấm: confirm ("Xác minh hồ sơ và cấp mã bệnh nhân?"), gọi `patientService.verify`, cập nhật `patient` bằng kết quả, `showToast` thành công/lỗi.
  - Không thêm trang mới.

## 10. Bảo mật, quyền riêng tư, chống trùng

- Tài khoản tự đăng ký chỉ thấy hồ sơ do chính nó tạo. Không auto-link, không đọc dữ liệu hồ sơ có sẵn.
- Mã kích hoạt vẫn là cách duy nhất để nhận hồ sơ đã có (kèm OTP/Google link như hiện tại).
- Hồ sơ Pending chưa có mã bệnh nhân; chỉ nhân viên có quyền `patients.verify` mới xác minh.
- Rate limit `portal-access`; proxy kiểm tra same-origin; cookie HttpOnly.
- Consent bắt buộc và được lưu phiên bản.
- Hệ quả đã biết: bệnh nhân đã có hồ sơ mà tự đăng ký sẽ tạo thêm hồ sơ Pending trùng người. Nhân viên thấy badge "Chờ xác minh"; merge thủ công là việc của Phase 5. Tài liệu vận hành phải ghi rõ.

## 11. Kiểm thử

### 11.1 Application tests

File mới: `tests/DentalManagement.Application.Tests/PatientOnboardingTests.cs` (dùng lại `PortalFixture` hoặc fixture mở rộng).

| Test | Kỳ vọng |
|---|---|
| Tạo hồ sơ thành công | Patient `Portal/Pending`, không mã, có membership; link `Self`; consent version/at; resolver trả `Authenticated` |
| Trùng SĐT + ngày sinh với hồ sơ có sẵn | Tạo `Patient.Id` mới, không trả hồ sơ cũ |
| SĐT sai | `portal.invalid_profile`, không ghi dữ liệu |
| Thiếu consent | `portal.invalid_profile` |
| Chi nhánh không hoạt động | `portal.clinic_unavailable` |
| Tài khoản đã có link | `portal.profile_exists` |
| Không có session | `portal.unauthorized` |
| Hồ sơ tạo xong được đặt lịch | `PortalPortalService.BookAsync`/CreateAppointment nhận `PatientId` (kiểm tra ở mức service nếu fixture hỗ trợ) |

### 11.2 Frontend E2E

`frontend/tests/e2e/patient-login.spec.ts`:

- Cập nhật kỳ vọng copy ở trang đăng ký (bỏ câu "liên kết hồ sơ bằng mã do phòng khám cấp").
- Test mới: mock `/api/portal/account` trả `hasLinkedRecord: false, fullName`; onboarding hiển thị; một chi nhánh tự chọn; submit gửi đúng payload `/api/portal/profile`; sau thành công account trả linked và dashboard hiển thị hồ sơ.
- Quét axe cho form onboarding ở mobile 360px; không tràn ngang.
- Test nút xác minh ở trang bệnh nhân (mock API) nếu khả thi trong bộ hiện có.

### 11.3 Lệnh xác minh

```
dotnet test
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run lint
npx playwright test (trong frontend, nếu môi trường cho phép)
```

## 12. Tài liệu cần cập nhật

- `docs/PATIENT_PORTAL_MULTI_PROFILE.md`: đánh dấu onboarding đã có; mục "Còn lại" chỉ còn merge/switch UI.
- `docs/GLOBAL_PATIENT_MODEL.md`: roadmap Phase 3 → đã triển khai phần tạo hồ sơ Pending.
- `docs/PATIENT_SOCIAL_SIGN_IN.md`: tài khoản có thể tự tạo hồ sơ mà không cần mã; mã dùng cho hồ sơ cũ.
- `README.md`: mô tả cổng bệnh nhân tự đăng ký + xác minh.
- `docs/PRODUCTION_DEPLOYMENT.md`: bổ sung bước kiểm tra hồ sơ Pending và xác minh.

## 13. Triển khai

1. Backend trước (endpoint mới tương thích ngược; frontend cũ vẫn dùng mã).
2. Frontend sau.
3. Không migration, không thay đổi container/hạ tầng.
4. Kiểm tra sau deploy: đăng ký email mới → onboarding → đặt lịch; nhân viên xác minh → mã BN xuất hiện; tài khoản cũ có mã vẫn liên kết bình thường.

## 14. Quyết định của người viết (có thể sửa khi duyệt)

- SĐT bắt buộc, ngày sinh không bắt buộc.
- Consent bắt buộc, version `portal-onboarding-v1`, nội dung như mục 6.3.
- Onboarding chỉ khi tài khoản chưa có liên kết nào; chưa làm UI thêm hồ sơ thứ hai.
- Hồ sơ Pending được đặt lịch ngay (khớp `GLOBAL_PATIENT_MODEL.md` §7).
- Bao gồm nút xác minh cho nhân viên trong phạm vi này.
- Danh sách chi nhánh công khai chỉ trả `id`, `name`.

## 15. Ngoài phạm vi / giai đoạn sau

- Merge hồ sơ trùng + UI merge candidates.
- Chuyển đổi nhiều hồ sơ trên UI.
- Xác thực email/OTP bắt buộc trước khi dùng cổng.
- Hạn chế số hồ sơ mỗi tài khoản theo chi nhánh.
