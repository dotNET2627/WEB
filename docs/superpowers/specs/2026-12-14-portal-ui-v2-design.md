# Thiết kế Portal v2 — giao diện bệnh nhân

Ngày: 2026-12-14
Phạm vi đợt này: Phase 0 + 1 + 2 + 4. Phase 3 (backend mới) và nâng cấp landing quảng cáo: đợt sau.

## Mục tiêu

- Bệnh nhân mở portal thấy ngay việc quan trọng: lịch hẹn tiếp theo, toa mới, nợ cần trả, trạng thái xác minh.
- Phơi dữ liệu đã có qua API nhưng UI chưa dùng: hồ sơ đa chi nhánh (`/profiles`, chọn hồ sơ), bệnh sử (`/medical-history`), sơ đồ răng (`/odontogram`).
- Một kiểu hiển thị cho mỗi loại dữ liệu; bỏ trùng lặp component và logic.
- Chạy tốt mobile 360px tới desktop 1440px, bàn phím, screen-reader cơ bản (axe sạch).

## Ngoài phạm vi đợt này

- Backend mới: yêu cầu huỷ/đổi lịch, thông báo nhắc hẹn/toa, tự sửa SĐT/ngày sinh. (Phase 3, đợt sau.)
- Nâng cấp landing quảng cáo `/portal`. Đợt sau; đợt này giữ nguyên, kể cả các điểm đã biết: card lịch hẹn hardcode, mô tả tính năng chưa có.
- PWA push, chat, thanh toán online, app native.
- Dashboard nhân viên/admin và các file WIP của người dùng.

## Ràng buộc

- Chỉ dùng API sẵn có (`/api/v1/portal/*` qua proxy `/api/portal/*`): `me`, `doctors`, `availability`, `appointments`, `prescriptions`, `medical-history`, `odontogram`, `invoices`, `profiles`, `profiles/{id}/select`, `auth/account`, `auth/profile`, `auth/redeem`, `auth/session`.
- Giữ luồng auth hiện tại: cookie `dental_patient_session`, onboarding tạo hồ sơ Pending, liên kết bằng mã. Không đổi hành vi bảo mật.
- Giữ token/brand hiện có (`--color-primary`, `ui-button`, `ui-field` trong `globals.css`). Không thêm thư viện UI.
- Mọi trang dashboard nằm trong `PatientShell` (`components/portal/patient-shell.tsx`).

## Hướng đã chọn

**B — Portal v2 trên API sẵn có.** Đổi IA quanh một trang chủ thật; không endpoint mới ở đợt này.

- A (chỉ trang điểm CSS): rẻ nhưng giữ nguyên lỗi cấu trúc — không trang chủ, data chết, hai kiểu hiển thị toa thuốc. Loại.
- C (app portal riêng): tốn, trùng auth, khó bảo trì. Loại.

## Hiện trạng cần sửa (bằng chứng)

| Vấn đề | Vị trí |
|---|---|
| Dashboard có hồ sơ bị redirect thẳng sang records, không trang chủ | `portal/(dashboard)/dashboard/page.tsx:36` |
| `medical-history`, `odontogram` fetch nhưng không render | `portal/(dashboard)/records/page.tsx:19-20` |
| Không UI cho `/profiles` + select dù backend sẵn | `PatientPortalEndpoints.cs:76,90` |
| Mobile nav 4 mục chen nhau trong header | `components/portal/patient-shell.tsx:65` |
| Lọc lịch hẹn chỉ lọc trang 1 | `portal/(dashboard)/booking/page.tsx:34,49` |
| Toa thuốc: bảng ngang mobile + trùng logic records | `portal/(dashboard)/prescriptions/page.tsx:18` |
| `invoice.status` hiện tiếng Anh thô | `portal/(dashboard)/invoices/page.tsx:40` |
| `visitStatus` copy 2 nơi; pagination copy ở invoices; `getLayout` chết | records + booking; invoices; mọi trang dashboard |
| Loading chỉ text, không skeleton; font rơi về `system-ui` | `PortalRecords.tsx:55`; `globals.css:17` |

## Thiết kế

### Phase 0 — Nền móng

- **Font:** nạp webfont hỗ trợ đủ dấu tiếng Việt qua `next/font` tại root layout, `display: "swap"`, gán vào `--font-body`. Kiểm tra dấu trên mọi trang portal.
- **Component dùng chung** trong `features/portal/` (hoặc `components/portal/`):
  - `StatusBadge` — map trạng thái lịch hẹn/toa/hóa đơn sang nhãn + màu, một nguồn duy nhất.
  - `VisitList`, `PrescriptionCard` — thay bản copy ở records, booking, prescriptions.
  - `Pagination` — thay bản copy ở invoices và `Records`.
  - `Skeleton`, `EmptyState`, `ErrorState` — thống nhất loading/rỗng/lỗi kèm nút Thử lại.
- **Data hook:** giữ `usePortalData`; thêm tiền tố skeleton ở mức trang thay vì text trần.
- Dọn fetch chết (`medical-history`, `odontogram` ở records sẽ được dùng ở Phase 2 hoặc bỏ khỏi trang đó), bỏ `getLayout` chết.
- Validate: giữ validate submit hiện có của từng form; chỉ chuẩn hoá hiển thị lỗi theo field (role=alert + mô tả lỗi gắn với input), không đổi luật nghiệp vụ.

### Phase 1 — Shell + trang chủ

- **Mobile (< md):** bottom tab bar cố định — Trang chủ, Đặt lịch, Sổ khám, Tài khoản. Nội dung có `pb` đủ tránh tab bar che. Header rút gọn: logo + đăng xuất.
- **Desktop (>= md):** giữ top nav hiện tại, thêm lối vào Tài khoản và hiển thị tên người dùng từ `GET /me` (hoặc `auth/account`).
- **`/portal/dashboard` = trang chủ thật,** không redirect:
  - Thẻ hồ sơ: tên, mã BN (hoặc "Chưa cấp mã"), chi nhánh, badge "Chưa xác minh" khi Pending.
  - Lịch hẹn tiếp theo nổi bật (gần nhất chưa hoàn thành/huỷ) + nút Đặt lịch.
  - Toa thuốc mới nhất; hóa đơn còn nợ (tổng `outstandingAmount` > 0).
  - Tài khoản chưa có hồ sơ: giữ nguyên luồng onboarding/link mã hiện tại.
- Điều hướng Sổ khám (`/portal/records`) giữ nguyên URL để không vỡ liên kết cũ.

### Phase 2 — Từng màn hình

- **Đặt lịch (`booking`):** 2 bước trong một trang — (1) bác sĩ → ngày → giờ trống; (2) xem lại (bác sĩ, ngày, giờ, lý do) → Gửi. Danh sách "Lịch đã đặt": tab Sắp tới/Đã qua; lọc trạng thái tải theo `page` thật hoặc tải đủ các trang cần thiết, không lọc mù trang 1.
- **Sổ khám (`records`):** timeline theo lần khám: lịch hẹn, toa thuộc lần khám, hoá đơn liên quan. Thêm khối Bệnh sử và Sơ đồ răng từ API sẵn có (hiện fetch thừa). Desktop 2 cột giữ được nếu không rối; mobile xếp dọc.
- **Toa thuốc (`prescriptions`):** card dọc thay bảng; hướng dẫn dùng thuốc (`dosage`, `instructions`) đọc rõ; bỏ bản `<details>` trùng ở records.
- **Hóa đơn (`invoices`):** nhãn trạng thái tiếng Việt qua `StatusBadge`; mỗi hóa đơn một thẻ: số, ngày, tổng, còn nợ; rỗng = "Đã thanh toán hết" khi có hóa đơn nhưng nợ 0.
- **Tài khoản (tab mới):** xem hồ sơ cơ bản (tên, SĐT hồ sơ, ngày sinh, chi nhánh, mã BN/trạng thái xác minh), switcher hồ sơ dùng `/profiles` + `select`, liên kết thêm bằng mã (luồng sẵn ở `/portal/account`), đăng xuất. Route mới trong nhóm `(dashboard)`, đặt tên `/portal/profile` để không đụng `(auth)/account`.
- **Onboarding + auth:** giữ nguyên hành vi; chỉ đồng bộ style với component dùng chung. Landing: không đổi đợt này.

### Phase 4 — Kiểm chứng

- Playwright: ma trận bề rộng 360/390/768/1440 cho landing (không đổi), trang chủ, booking, sổ khám, toa, hóa đơn, tài khoản; mẫu đăng nhập sẵn có.
- axe trên các trang chính; kiểm bàn phím tới bottom bar và wizard đặt lịch; kiểm tràn chữ ở 360px.
- Ảnh chụp trước/sau mỗi màn hình để duyệt.
- `dotnet test` không đổi (không đụng backend); typecheck sạch ở file thay đổi; lint hiện lỗi config có sẵn — chỉ ghi nhận, không sửa đợt này.

## Cấu trúc file dự kiến

- Mới: `frontend/src/components/portal/BottomNav.tsx` (hoặc trong `patient-shell.tsx`), component dùng chung ở `frontend/src/features/portal/` (`StatusBadge`, `VisitList`, `PrescriptionCard`, skeleton/empty/error), trang `/portal/profile`.
- Sửa: `patient-shell.tsx`, `(dashboard)/dashboard/page.tsx`, `(dashboard)/booking/page.tsx`, `(dashboard)/records/page.tsx`, `(dashboard)/prescriptions/page.tsx`, `(dashboard)/invoices/page.tsx`, `PortalRecords.tsx`. Layout gốc cho font.
- Không đụng: backend, landing, auth pages (trừ style nếu component dùng chung buộc phải chạm), file WIP của người dùng.

## Rủi ro đã biết

- Bottom bar + `PatientShell` dùng chung nhiều trang: phải kiểm trang chưa có hồ sơ (onboarding) không bị tab bar che nút gửi.
- Switcher hồ sơ đổi ngữ cảnh dữ liệu (`me`, appointments...): mọi trang phải refetch sau select; test chuyển hồ sơ ở Phase 4.
- Font web làm thay đổi layout nhẹ: chụp trước/sau bắt buộc.
