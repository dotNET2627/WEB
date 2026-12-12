# Bệnh nhân toàn hệ thống (Global Patient)

## 1. Quyết định

Chuyển `Patient` từ **hồ sơ thuộc một chi nhánh** thành **định danh toàn chuỗi**.
Chi nhánh trở thành **membership** của bệnh nhân.

Dữ liệu vận hành vẫn giữ nguyên `clinicId + patientId`:

- lịch hẹn
- toa thuốc
- hóa đơn
- kế hoạch điều trị
- ảnh y tế
- bảo hiểm

Lý do: các bản ghi này là dữ liệu của từng chi nhánh, không phải danh tính của con người.
Gộp chúng sẽ phá vỡ cách ly dữ liệu và làm phức tạp báo cáo.

## 2. Mô hình dữ liệu

### `Patient` (global)

| Trường | Ý nghĩa |
|---|---|
| `id` | Định danh toàn chuỗi |
| `patientCode` | Mã toàn chuỗi, dạng `BN-000001` |
| `fullName` | Họ tên |
| `phoneNumber`, `phoneNormalized` | SĐT hiển thị và SĐT chuẩn hoá để chống trùng |
| `dateOfBirth` | Ngày sinh |
| `source` | `Staff` hoặc `Portal` |
| `verificationStatus` | `Pending` hoặc `Verified` |
| `verifiedAt`, `verifiedBy` | Ai xác minh, khi nào |
| `clinics[]` | Membership: `{ clinicId, legacyPatientCode, firstVisitAt, addedAt }` |
| `medicalHistory`, `teeth` | Giữ nguyên |
| `isDeleted`, `createdAt`, `updatedAt` | Giữ nguyên |

`Patient` **không còn** `clinicId`.

### Vì sao embed `clinics` thay vì collection riêng

- Một người chỉ thuộc vài chi nhánh; số lượng nhỏ và có biên.
- Lọc theo chi nhánh vẫn là một query + multikey index, không cần `$lookup`.
- Thêm membership nguyên tử: filter `clinics.clinicId != clinicId` + `$push`.
- Đọc chi tiết bệnh nhân kèm toàn bộ chi nhánh trong một document.

Đánh đổi: không có collection membership độc lập, nên lịch sử thêm/bớt membership phải ghi `auditLogs`.

## 3. Mã bệnh nhân

- Mã toàn chuỗi sinh bởi counter `counters/_id=patientCode`, format `BN-000001`.
- Nhân viên tạo hồ sơ → `Verified`, có mã ngay.
- Portal tạo hồ sơ → `Pending`, chưa có mã; nhân viên xác minh mới sinh mã.
- Mã cũ theo chi nhánh lưu ở `clinics[].legacyPatientCode`, vẫn tìm kiếm được.
- Migration giữ mã cũ nếu không trùng toàn cục; mã trùng thì sinh mã mới.

## 4. Chống trùng

Chuẩn hoá SĐT bằng `MobilePhone.Normalize` và so khớp `dateOfBirth`.

### Nhân viên tạo hồ sơ

| Tình huống | Hành vi |
|---|---|
| Khớp SĐT + ngày sinh, đã thuộc chi nhánh | Trả hồ sơ cũ (idempotent) |
| Khớp SĐT + ngày sinh, chưa thuộc chi nhánh | Thêm membership, trả hồ sơ cũ |
| Không khớp | Tạo hồ sơ mới |

### Portal tạo hồ sơ (Phase 3)

Đã triển khai: `POST /api/v1/portal/auth/profile` tạo hồ sơ Pending, nhân viên xác minh để sinh mã.

| Tình huống | Hành vi |
|---|---|
| Khớp SĐT + ngày sinh | **Không** tự liên kết; yêu cầu mã hồ sơ/OTP để nhận hồ sơ cũ |
| Không khớp | Tạo hồ sơ `Pending` mới |

Không auto-merge theo tên. Merge do nhân viên xác nhận (Phase 5).

## 5. Xác minh

- `POST /api/v1/patients/{id}/verify`, quyền `patients.verify`.
- Nhân viên phải có membership ở chi nhánh đang đăng nhập.
- Idempotent: hồ sơ đã xác minh trả nguyên trạng.
- Audit `patient.verify`.

## 6. Phân quyền xem dữ liệu

- **Phase 1**: giữ nguyên hành vi hiện tại — mọi truy vấn staff lọc theo membership của chi nhánh.
- **Phase 2**: thêm `patients.read_all` cho Admin/Doctor; mọi lần đọc cross-clinic ghi audit.
- Lễ tân chỉ thấy nhân khẩu + lịch hẹn của chi nhánh mình, không thấy bệnh án chi nhánh khác.

Bệnh nhân toàn hệ thống **không** có nghĩa là mọi nhân viên thấy mọi dữ liệu.

## 7. Ảnh hưởng portal (Phase 3)

- Link bỏ `clinicId`, chỉ còn `patientId` global.
- `PortalProfileSummary` trả thêm `clinics` và `verificationStatus`.
- Đặt lịch: identity = `patientId` global + `clinicId` chọn lúc đặt; kiểm tra membership.
- Hồ sơ `Pending` được đặt lịch kèm badge "chưa xác minh"; mã sinh khi verify.
- Backfill link cũ: gộp theo `patientId`, giữ clinic đầu tiên.

Phase 1 không đổi portal; link vẫn giữ `clinicId` để tương thích.

## 8. Migration

Chiến lược expand/contract:

1. **Expand**: thêm `clinics`, `source`, `verificationStatus`, `phoneNormalized`; giữ `clinicId` cũ để rollback.
2. **Backfill** một lần, marker `2026-12-global-patient-v1`.
3. Tạo unique index `uq_patients_patient_code` **sau** backfill.
4. **Contract** (Phase 5): bỏ `clinicId`, bỏ index cũ, bỏ fallback legacy.

Migration idempotent:

- Bỏ qua document đã có `clinics`.
- Dedup mã trước khi tạo unique index.
- Chạy lại được nếu crash giữa chừng.

## 9. Roadmap

| Phase | Nội dung | Trạng thái |
|---|---|---|
| 1 | Domain + persistence + migration + staff create/verify + API/DTO + seed + frontend tối thiểu | Plan này |
| 2 | Cross-clinic read + `patients.read_all` + audit | Sau Phase 1 |
| 3 | Portal global link + tạo hồ sơ `Pending` + booking theo chi nhánh + switcher | Đã triển khai (trừ UI switcher) |
| 4 | UI nhân viên: membership, verify, merge candidates | Sau Phase 3 |
| 5 | Merge tool + contract migration | Cuối |

## 10. Rủi ro và giảm thiểu

| Rủi ro | Giảm thiểu |
|---|---|
| Mã bệnh nhân đổi | Giữ mã cũ trong `legacyPatientCode`; thông báo trước khi migrate |
| Unique index tạo thất bại do trùng mã | Migration dedup trước khi tạo index |
| Quên kiểm tra membership | Mọi truy vấn staff đi qua `IPatientRepository.Active(clinicId)`; không query trực tiếp |
| Rollback | Giữ `clinicId` trong document; backup trước migration |
| Hồ sơ trùng người | Chỉ auto-reuse khi SĐT + ngày sinh khớp; portal không auto-link |
