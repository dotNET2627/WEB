# Admin UI rebuild — Thiết kế

- **Ngày:** 2026-12-12
- **Trạng thái:** Đã duyệt và triển khai (2026-12-12)
- **Phạm vi:** toàn bộ route `/admin` (dashboard, nhân sự, vai trò, nhật ký, chi nhánh, thiết lập, đăng nhập, guard/loading).
- **Không đụng:** `cashier-shifts`, `insurance`, `components/layout/sidebar.tsx`, spec portal đang có trong working tree.

## 1. Mục tiêu

Đưa khu quản trị về cùng một hệ với sản phẩm:

1. **Đồng nhất:** dùng token hiện hành (`tokens.css`), không còn slate/indigo/rounded-2xl/shadow-md rời rạc.
2. **Thao tác nhanh:** bảng dày, filter rõ, master-detail cho vai trò, drawer cho form, xác nhận cho thao tác nhạy cảm.
3. **Thật:** bỏ mock; clinics dùng CRUD `/api/v1/clinics`; settings chỉ giữ preference/session có thật.

### Người dùng và thành công

- SuperAdmin quản trị toàn chuỗi, thường xuyên cấp quyền, tạo tài khoản, kiểm tra audit.
- Thành công: tìm thấy thông tin trong một lần quét; thao tác ít bước; không phải đoán quyền nào đang bật; không gặp màn hình giả.

### Không làm

- Không thêm backend/API mới.
- Không đổi nghiệp vụ, quyền, endpoint hay schema.
- Không tạo visual world mới; không dark theme; không chart giả/trend giả.
- Không giữ JWT TTL, connection string, maintenance mode khi không có API.
- Không sửa các trang nhân viên ngoài phần dùng chung tối thiểu.

## 2. Phương án

| Phương án | Mô tả | Đánh đổi |
|---|---|---|
| **A. Brand-aligned rebuild (chọn)** | Giữ route/API; rebuild shell + 6 màn theo token teal; đổi IA/form/table | Công sức vừa; đúng mục tiêu; không có bản sắc riêng cho admin |
| B. Admin command center | Rail tối/mật độ cao, dashboard khác hệ nhân viên | Ấn tượng hơn nhưng tách sản phẩm, scope/rủi ro cao |
| C. Light polish | Đổi màu/spacing/header, giữ nguyên IA | Nhanh nhưng không sửa form chen danh sách, quyền raw string, trang giả |

## 3. Visual authority & design language

- **Mode:** Operate. Ưu tiên quét nhanh, quen thuộc, ít trang trí.
- **Kế thừa:** token hiện hành trong `frontend/src/styles/tokens.css`; không tạo DESIGN.md mới cho world khác. Ghi nhận hệ hiện hành khi kết thúc.
- **Màu:** nền `--color-bg`; sidebar/toolbar `--color-surface-muted`; surface `--color-surface`; border `--color-border`; primary teal; status dùng cặp `--status-*`.
- **Bo góc:** `--radius` 8px cho mọi panel/button/field; không `rounded-full` trừ badge trạng thái nhỏ (dùng `StatusTag`).
- **Đổ bóng:** chỉ overlay/drawer (`--shadow-overlay`); panel phẳng, viền 1px.
- **Typography:** system stack; page title 28px/600; section title 18px/600; body 16px; table/label 14px; metadata 13px. Không dùng font display.
- **Khoảng cách:** thang 4/8/16/24/40; page gap 24; panel padding 20–24; form gap 16.
- **Motion:** 150–200ms cho hover/focus/drawer; không animation trang trí; tôn trọng reduced-motion.
- **Icon:** lucide, 16/18px, cùng stroke; icon-only phải có `aria-label`.

### Direction contract

- **THESIS:** Phòng điều khiển của chuỗi nha khoa: dày thông tin nhưng điềm tĩnh, mọi thay đổi đều có dấu vết; từ chối template slate/indigo chung chung.
- **OWN-WORLD:** teal `#0E6B6B` trên nền trắng ngà lạnh, rail `#F6F8F8`, viền 1px `#D9DEE3`, radius 8px, status tag phẳng, không gradient, không chấm màu trang trí.
- **STORY:** SuperAdmin nhìn thấy sức khỏe toàn chuỗi, tìm đúng người/vai trò/sự kiện, thay đổi có xác nhận và tin kết quả đã được audit.
- **FIRST VIEWPORT:** shell 240px rail + header 64px; page title + mô tả; filter bar; surface dữ liệu; action chính ở góc phải trên. Không hero, không card trang trí.
- **FORM:** Operate control-room; phần mở rộng của hệ hiện hành, không chạy concept tournament. `seed: none (pinned)` — "A — Brand-aligned rebuild; inherit the incumbent teal token system; no new visual world."
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## 4. Shell & navigation

### AdminShell

- Grid `lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]`; nền `--color-bg`.
- Skip link "Chuyển đến nội dung".
- Sidebar desktop sticky full height; mobile dùng `Drawer placement="right"` (giữ hành vi hiện tại nhưng style token).
- Main `max-w-[96rem]` để bảng rộng; padding 16/24/32 theo breakpoint.
- Bọc `ToastProvider` cho admin (hiện chưa có) để thông báo thành công nhất quán.

### Sidebar

- Brand block: `Dental Care` + "Quản trị hệ thống" + chip "Toàn chuỗi".
- Nhóm:
  - **Giám sát:** Tổng quan, Nhật ký kiểm toán.
  - **Quản trị:** Nhân sự, Vai trò & phân quyền, Chi nhánh.
  - **Hệ thống:** Thiết lập.
- Item active: nền `--color-primary-soft`, chữ primary, vạch trái 2px; `aria-current="page"`.
- Item thường: chữ `--color-text`, hover `--color-surface-muted`.
- Footer: link "Cổng nhân viên" dạng `ui-button`, không chiếm chỗ nav.
- Bỏ logic `developmentOnly`; tất cả trang là thật.

### Header

- Sticky, cao 64px, viền dưới; nền surface.
- Trái: hamburger mobile + breadcrumb ngắn (Quản trị / Tên trang).
- Phải: chip "Toàn chuỗi", tên + email SuperAdmin, nút Đăng xuất.
- **Bỏ ClinicSwitcher** khỏi admin: admin không bị scope theo active clinic; dashboard có filter chi nhánh riêng. Tránh hiểu nhầm dữ liệu bị lọc.

### Guard/loading

- Giữ logic `AdminGuard`.
- Loading: khung skeleton token, không card `shadow-2xl`, không spinner trang trí; `role="status"`, chữ "Đang xác thực quyền quản trị…".

## 5. Từng màn hình

### 5.1 Dashboard `/admin/dashboard`

- Dùng API `/api/v1/admin/dashboard/summary?date=`.
- Header: "Tổng quan toàn chuỗi", mô tả ngắn; action "Làm mới" + "Cập nhật lúc…".
- Filter bar: ngày báo cáo, chi nhánh (Tất cả + từng chi nhánh).
- 4 KPI tile thật: Lịch hẹn, Thực thu trong ngày, Đang khám, Cảnh báo kho. Không delta giả.
- "Trạng thái lịch hẹn": grid nhãn + số, có thanh tỷ lệ bằng token trạng thái (không dùng chart library).
- "Chỉ số theo chi nhánh": bảng sticky header, số căn phải, `tabular-nums`; chi nhánh ngừng hoạt động có `StatusTag`.
- Auto-refresh 60s khi tab visible; hiển thị trạng thái đang tải nhẹ, không nhảy layout.
- Loading: skeleton 4 tile + 2 panel. Error: alert + "Thử lại". Empty: panel hướng dẫn chọn ngày/chi nhánh.
- Không dùng lại y nguyên layout báo cáo nhân viên; tách `AdminDashboardView` dùng chung hook fetch với `OperationsOverviewView` nếu hợp lý, hoặc component riêng.

### 5.2 Nhân sự `/admin/users`

- `DataTable` + filter bar (tìm tên/email, chi nhánh, vai trò, trạng thái; nút Lọc, Xóa lọc).
- Cột:
  - Nhân sự: tên + email.
  - Phân công: chip `Vai trò · Chi nhánh`, đánh dấu "Mặc định"; nếu nhiều thì +N.
  - Trạng thái: `StatusTag` Hoạt động / Vô hiệu hóa / Tạm khóa; phụ chú thời gian khóa.
  - Thao tác: Phân quyền, Vô hiệu hóa/Kích hoạt, Mở khóa (nếu đang khóa). Tài khoản hệ thống chỉ có tag "Hệ thống", không action.
- Tạo tài khoản / phân quyền: `Drawer` (không thay cả danh sách). Form giữ các field hiện có: họ tên, email, mật khẩu ban đầu, danh sách phân công, chi nhánh mặc định, lý do, mật khẩu quản trị.
- Vô hiệu hóa/kích hoạt/mở khóa: dialog xác nhận có lý do + mật khẩu quản trị.
- Sau lưu: đóng drawer, toast, reload đúng trang hiện tại.
- Empty/error/loading qua `DataTable`; lỗi lookup riêng.

### 5.3 Vai trò `/admin/roles`

- Master-detail:
  - Trái: danh sách vai trò (tên, mô tả 1 dòng, tag "Hệ thống"), nút "Tạo vai trò"; active rõ.
  - Phải: header vai trò + mô tả; **Permission matrix** nhóm theo module, nhãn tiếng Việt, mô tả ngắn; checkbox mỗi quyền; "Chọn tất cả" theo module; đếm "đã chọn X/Y".
- Vai trò hệ thống: read-only, giải thích "Vai trò hệ thống không thể sửa quyền".
- Tạo vai trò: `Drawer` gồm mã, mô tả, matrix, lý do + mật khẩu quản trị.
- Sửa quyền: lưu ngay trên panel (sticky action bar) hoặc Drawer; chọn một cách và giữ nhất quán. Đề xuất: matrix inline + action bar cuối panel, vì so sánh quyền dễ hơn trong drawer.
- `permission-catalog.ts` map key → nhãn/mô tả/module; key lạ fallback về key. Không hiển thị raw `patients.create` làm nhãn chính.
- Loading skeleton 2 cột; error alert + retry; empty role list có CTA tạo.

### 5.4 Nhật ký `/admin/audit-logs`

- Header + action "Xuất CSV".
- Security alerts: panel cảnh báo 15 phút; nếu không có, dòng "Chưa có hoạt động đạt ngưỡng"; nút cập nhật.
- Filter bar: mã người thực hiện (UUID, hint), hành động, từ/đến; Lọc, Xóa lọc.
- `DataTable`:
  - Thời gian (tabular-nums), Hành động (nhãn tiếng Việt), Người thực hiện (rút gọn + full trong detail), Đối tượng, Chi nhánh, Chi tiết.
  - Click row mở `Drawer` chi tiết: actor, IP, clinic, entity, reason, before/after (mono, wrap), id.
- Export CSV: dialog nhập mật khẩu quản trị; tải file; lỗi inline.
- Phân trang bằng DataTable; giữ filter trong URL? Hiện state nội bộ; giữ nguyên để tránh scope, hoặc sync URL nếu dễ. Không bắt buộc.
- Map operation labels đầy đủ; operation lạ hiển thị key + "Chưa có nhãn".

### 5.5 Chi nhánh `/admin/clinics`

- Dữ liệu thật: `clinicService.getClinics({ search, page, pageSize })`.
- Filter bar: tìm kiếm; trạng thái (Tất cả/Hoạt động/Ngừng).
- `DataTable`:
  - Chi nhánh: tên + địa chỉ.
  - Liên hệ: hotline/email.
  - Giờ mở cửa: tóm tắt (ví dụ "T2–T6 08:00–20:00" hoặc "Chưa cấu hình").
  - Trạng thái: `StatusTag`.
  - Cập nhật: `formatDateTime(updatedAt)`.
  - Thao tác: Sửa; Ngừng hoạt động/Kích hoạt.
- Tạo/sửa: `Drawer` với các field API: tên, địa chỉ, SĐT, email, mô tả, logo URL (optional), lịch 7 ngày (mở/đóng + giờ), trạng thái.
- Lưu: `createClinic`/`updateClinic`; `UpdateClinicRequest` bổ sung `isActive?: boolean`.
- Ngừng hoạt động/kích hoạt: `ConfirmDialog` (không cần admin password vì API không yêu cầu); gọi update với đầy đủ field hiện có + `isActive`.
- Không hiển thị số nhân sự/bệnh nhân/gói dịch vụ/manager vì API không có; không bịa.
- Xóa cứng: không đưa lên UI chính; ưu tiên ngừng hoạt động để bảo toàn dữ liệu. Nếu cần, để trong menu phụ và cảnh báo.
- Bỏ `activateClinic`/`deactivateClinic` khỏi service nếu không dùng (endpoint không tồn tại); hoặc sửa thành update.

### 5.6 Thiết lập `/admin/settings`

Không có API cấu hình server. Trang mới chỉ chứa thứ thật:

1. **Hiển thị bảng**
   - Mật độ: Tiêu chuẩn 48px / Gọn 36px.
   - Số hàng mặc định: 20/50/100.
   - Lưu localStorage: `admin_table_density`, `admin_page_size`.
   - Áp dụng thật: DataTable admin đọc preference khi khởi tạo; settings có preview nhỏ.
2. **Phiên hiện tại**
   - Tên, email, vai trò, clinic đang active (nếu có), trạng thái phiên.
   - Nút "Đổi mật khẩu" → `/settings/change-password` (trang có thật).
   - Nút "Đăng xuất" (dùng `useAuth().logout`).
3. **Chuyển động & thông báo**
   - "Giảm chuyển động" (localStorage `admin_reduce_motion`), áp dụng class/attribute lên `<html>` và CSS tương ứng; chỉ giữ nếu có tác dụng thật.
   - Không giữ âm thanh nếu chưa có cơ chế phát thực tế; có thể bỏ.
4. **Thông tin hệ thống**
   - Chỉ hiển thị dữ liệu thật đọc được từ client: tên sản phẩm, route, phiên bản package nếu có. Không bịa uptime/DB/JWT.
- Bỏ hoàn toàn: JWT TTL, connection string, bảo trì, sao lưu, trạng thái DB giả.
- Lưu preference bằng toast; nút "Lưu thiết lập" thật.

### 5.7 Đăng nhập `/admin/login`

- Giữ `CredentialsLogin admin` và `AccessPage`; chỉnh theo token:
  - Nền surface, chữ token, primary teal; input `.ui-field`.
  - Cột trái: label "Khu vực quản trị", title, mô tả; bổ sung 3 gạch đầu dòng giá trị thật (quản lý chi nhánh, phân quyền, audit) — không bịa số liệu.
  - Form: email, mật khẩu, hiện/ẩn, ghi nhớ, lỗi `role=alert`, nút primary full-width.
  - Sample account chỉ dev.
- Không đổi luồng redirect/returnUrl.

## 6. Component & file plan

### Component dùng chung (mới)

- `frontend/src/components/admin/admin-ui.tsx`
  - `AdminPageHeader` (eyebrow, title, description, actions).
  - `AdminPanel` (section surface + optional title/description/actions).
  - `AdminAlert` (success/error/info/warning + optional action).
  - `AdminActionDialog` (Drawer-based confirm có reason/password; dùng cho users/audit export).
  - `AdminEmptyState` (nếu không dùng DataTable).
- `frontend/src/features/staff-admin/permission-catalog.ts`
- `frontend/src/lib/admin-preferences.ts` (read/write localStorage, default values, hook nhỏ)
- `frontend/src/features/admin/AdminDashboardView.tsx` (nếu tách khỏi OperationsOverviewView)

### Sửa

- `components/admin/admin-shell.tsx`
- `components/admin/admin-sidebar.tsx`
- `components/admin/admin-header.tsx`
- `components/admin/admin-guard.tsx`
- `app/admin/(dashboard)/layout.tsx` (ToastProvider)
- `features/staff-admin/controls.tsx` (class token, bỏ slate)
- `features/staff-admin/StaffUsers.tsx`
- `features/staff-admin/StaffAssignmentForm.tsx` (dùng trong Drawer)
- `features/staff-admin/AuditAlerts.tsx`
- `features/staff-admin/CredentialsLogin.tsx`
- `app/admin/(dashboard)/dashboard/page.tsx`
- `app/admin/(dashboard)/roles/page.tsx`
- `app/admin/(dashboard)/audit-logs/page.tsx`
- `app/admin/(dashboard)/clinics/page.tsx`
- `app/admin/(dashboard)/settings/page.tsx`
- `types/clinic.ts` (`isActive?`)
- `services/clinic-service.ts` (bỏ/sửa activate/deactivate nếu cần)

### Không sửa

- Backend, endpoint, quyền, schema.
- Trang nhân viên ngoài `OperationsOverviewView`/`AccessPage`/`ToastProvider` dùng chung.
- Các file đang thay đổi trong working tree của người khác.

## 7. Dữ liệu & trạng thái

- Mọi màn hình phải có: loading (skeleton), error + retry, empty, success, disabled, focus, hover.
- Không hiển thị số liệu không có trong API.
- Ngày/tiền dùng `formatDateTime`, `formatVND`; số `Intl.NumberFormat("vi-VN")`.
- Form: validate client-side cơ bản; lỗi server hiển thị gần action, không nuốt.
- Thao tác nhạy cảm: disable nút khi đang gửi; chống double submit; reset password sau khi dùng.

## 8. Responsive & accessibility

- Sidebar → drawer < 1024px; header gọn; bảng scroll ngang có `role="region"`, `tabIndex=0`.
- Filter bar wrap; action button không bị cắt; drawer full height mobile.
- Focus-visible toàn cục; skip link; `aria-current`, `aria-pressed`, `aria-busy`, `role=status/alert`.
- Mọi input có label; lỗi gắn `aria-describedby`; icon-only có `aria-label`.
- Tương phản AA; status không chỉ dựa vào màu.
- `prefers-reduced-motion` tôn trọng.

## 9. Kiểm chứng

1. `npm run typecheck`, `npm run lint`, `npm run build` trong `frontend`.
2. Chạy dev server + API local; đăng nhập SuperAdmin.
3. `impeccable shot` desktop 1440 + mobile 390 cho: `/admin/login`, `/admin/dashboard`, `/admin/users`, `/admin/roles`, `/admin/audit-logs`, `/admin/clinics`, `/admin/settings`.
4. Kiểm tra tương tác: mở drawer tạo user/role/clinic, lọc, phân trang, export CSV, xác nhận trạng thái, empty/error.
5. `impeccable detect --json --changed`, sửa finding cơ học.
6. `web-design-guidelines` audit changed files; fix P0/P1.
7. Không có ảnh hưởng tới `cashier-shifts`/`insurance`/sidebar nhân viên.

## 10. Định nghĩa hoàn thành

- [ ] Không còn `slate`/`indigo`/`rounded-2xl`/`shadow-md` trong route admin (trừ class chung ngoài scope).
- [ ] Shell, header, sidebar, guard dùng token.
- [ ] Users: DataTable + drawer + filter + confirm; không còn form thay cả danh sách.
- [ ] Roles: master-detail + permission matrix nhãn tiếng Việt.
- [ ] Audit: bảng + drawer chi tiết + export dialog.
- [ ] Clinics: CRUD thật từ API; không mock.
- [ ] Settings: chỉ preference/session thật; không JWT/DB/maintenance giả.
- [ ] Loading/error/empty/disabled/focus đầy đủ.
- [ ] Responsive 390/1440; keyboard; screen reader label.
- [ ] Typecheck/lint/build pass; screenshot + detect + audit evidence.
- [ ] PRODUCT.md, DESIGN.md (hệ hiện hành), surface brief, plan được cập nhật.

## 11. Quyết định mở

- Không có. Settings server-side (JWT/DB/maintenance) bị loại vì không có API; nếu muốn, cần phase backend riêng.
