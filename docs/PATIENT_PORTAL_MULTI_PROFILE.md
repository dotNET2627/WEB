# Cổng bệnh nhân đa chi nhánh, nhiều hồ sơ

Giai đoạn 0–1 đã triển khai mô hình **một tài khoản quản lý nhiều hồ sơ**. Mỗi hồ sơ vẫn thuộc một chi nhánh (`Patient.ClinicId`); tài khoản email/Google có thể liên kết hồ sơ ở nhiều chi nhánh.

## Mô hình dữ liệu

`patientAccountLinks` là nguồn liên kết chính:

| Trường | Ý nghĩa |
|---|---|
| `accountSubjectHash` | Hash danh tính email/Google của tài khoản |
| `provider` | `Email`, `Google`, `Microsoft` (legacy) |
| `patientId`, `clinicId` | Hồ sơ được liên kết |
| `relationship` | `Self`, `Child`, `Parent`, `Spouse`, `Other` |
| `consentVersion`, `consentAt` | Đồng ý điều khoản (dành cho onboarding) |
| `createdAt`, `createdBy` | Nguồn tạo liên kết |
| `verifiedAt`, `verifiedBy` | Thời điểm xác minh |
| `lastUsedAt` | Lần cuối chọn hồ sơ |

Index:

- Unique `(accountSubjectHash, patientId)` — chống liên kết trùng.
- `(patientId, clinicId)` — nhân viên xem tài khoản của hồ sơ.
- `(accountSubjectHash, createdAt)` — danh sách hồ sơ của tài khoản.

`patientPortalAccess` tiếp tục giữ mã kích hoạt, phiên legacy/OTP và các trường danh tính cũ để tương thích. Khi cấp mã mới, hệ thống chỉ cập nhật `inviteHash`/`inviteExpiresAt`, không xóa liên kết hay phiên hiện có.

### Tự tạo hồ sơ (đã triển khai)

Tài khoản chưa có liên kết thấy form tạo hồ sơ tại `/portal/dashboard`. Gửi form gọi `POST /api/v1/portal/auth/profile`, tạo trong một transaction: `Patient` với `source = Portal`, `verificationStatus = Pending`, membership chi nhánh, liên kết `Self` trong `patientAccountLinks` và consent `portal-onboarding-v1`. Hồ sơ chưa có mã bệnh nhân nhưng đặt lịch được ngay.

Nhân viên xác minh qua `POST /api/v1/patients/{id}/verify` để sinh mã `BN-xxxxxx`. Hệ thống không auto-link hồ sơ cũ theo số điện thoại/ngày sinh; mã kích hoạt vẫn là đường duy nhất để mở hồ sơ đã có tại phòng khám.

## Chọn hồ sơ

API đọc header `X-Patient-Id`. Header chỉ là **gợi ý chọn hồ sơ**; backend luôn kiểm tra liên kết thuộc đúng tài khoản, hồ sơ chưa xóa và chi nhánh còn hoạt động.

- Không có header, tài khoản có đúng một hồ sơ: tự chọn.
- Không có header, tài khoản có nhiều hồ sơ: `409` với `title = portal.profile_required` và danh sách `profiles`.
- Header trỏ hồ sơ không thuộc tài khoản: `404 portal.profile_not_found`.
- Tài khoản hợp lệ nhưng chưa có liên kết: `403 portal.record_required`.

Fallback: nếu tài khoản chưa có bản ghi `patientAccountLinks`, API đọc liên kết cũ trong `patientPortalAccess` để không làm hỏng phiên trước migration.

## API

| API | Việc |
|---|---|
| `GET /api/v1/portal/profiles` | Danh sách hồ sơ của tài khoản + hồ sơ đang chọn |
| `POST /api/v1/portal/profiles/{patientId}/select` | Kiểm tra và ghi nhận hồ sơ đang dùng |
| `GET /api/v1/portal/auth/account` | Trạng thái tài khoản, `profileRequired`, danh sách hồ sơ |
| `GET /api/v1/portal/me` | Hồ sơ đang dùng (cần `X-Patient-Id` nếu có nhiều hồ sơ) |

Các API bệnh nhân khác (`/doctors`, `/availability`, `/appointments`, `/prescriptions`) dùng cùng resolver.

## Migration

`MongoDataMigrationHostedService` chạy sau khi `MongoIndexInitializerHostedService` tạo index:

1. Đọc `patientPortalAccess` có `emailSubjectHash`, `googleSubjectHash` hoặc `microsoftSubjectHash`.
2. Tạo liên kết tương ứng trong `patientAccountLinks`, đánh dấu đã xác minh.
3. Ghi marker `2026-12-portal-account-links-v1` vào `schemaMigrations`.

Migration idempotent nhờ unique index và marker. OTP legacy chưa backfill vì vẫn dùng phiên một hồ sơ.

## Còn lại cho giai đoạn sau

- Cookie `portal_profile` và bộ chuyển hồ sơ trên giao diện.
- Thêm hồ sơ thứ hai từ UI.
- Merge hồ sơ trùng; UI chuyển đổi nhiều hồ sơ và thu hồi từng liên kết.
- Backfill OTP và bỏ các unique index danh tính toàn cục khi chuyển hẳn sang bảng liên kết.
