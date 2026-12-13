# Dental Care — Design System (incumbent)

> Ghi nhận hệ hiện hành đang dùng trong code. Không phải redesign; nguồn sự thật là token và component đang ship.

## Visual authority

- **Mode:** Operate cho toàn bộ khu nhân viên và quản trị; Read cho nội dung dài; Persuade cho trang giới thiệu.
- **Nguồn token:** `src/styles/tokens.css`; component utilities trong `src/app/globals.css`.
- **Ngôn ngữ:** tiếng Việt; mật độ cao; quen thuộc hơn trang trí.
- **Không dùng:** gradient trang trí, chấm màu nhấp nháy, card `shadow-md`, font display trong nhãn, template slate/indigo rời hệ.

## Color

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-primary` | `#0E6B6B` | Action chính, active, link, icon trạng thái |
| `--color-primary-hover` | `#0A5353` | Hover action chính |
| `--color-primary-soft` | `#EAF5F3` | Active nav, chip chọn, nền nhấn nhẹ |
| `--color-primary-contrast` | `#FFFFFF` | Chữ trên primary |
| `--color-bg` | `#FFFFFF` | Nền trang |
| `--color-surface` | `#FFFFFF` | Panel, bảng, form |
| `--color-surface-muted` | `#F6F8F8` | Rail/sidebar, toolbar, hover |
| `--color-text` | `#1B2430` | Chữ chính |
| `--color-text-muted` | `#4B5563` | Metadata, mô tả, nhãn phụ |
| `--color-border` | `#D9DEE3` | Viền 1px |
| `--color-border-input` | `#6B7280` | Viền field |
| `--color-danger` | `#B42318` | Lỗi, thao tác phá hủy |
| `--color-focus` | `#0E6B6B` | Focus ring |

**Status:** luôn dùng cặp `--status-*-bg` + `--status-*-fg` (neutral, info, success, warning, danger). Không truyền đạt trạng thái chỉ bằng màu; dùng `StatusTag` có nhãn chữ.

## Typography

- Một family: `--font-body` (system-ui, Segoe UI, system).
- Page title: `--text-h1` 28px, weight 600, line-height tight.
- Section title: 18px, weight 600.
- Body: 16px; table/label: 14px; metadata: 13px.
- Số liệu/tiền: `tabular-nums`.
- Không dùng font display trong UI vận hành. Không dùng clamp cho heading sản phẩm.
- Dấu `…` cho trạng thái loading; không dùng `...`.

## Shape, spacing, elevation

- Radius duy nhất: `--radius` = 8px cho panel, button, field, tag.
- Spacing scale: 4 / 8 / 16 / 24 / 40 / 64. Page gap 24; panel padding 20–24; form gap 16.
- Panel: nền surface, viền 1px, không shadow.
- Shadow chỉ cho overlay/drawer (`--shadow-overlay`).
- Sidebar width `--sidebar-w` = 240px; header `--topbar-h` = 56–64px; row 48px, compact 36px.

## Components

### Buttons

- `.ui-button`: nền surface, viền 1px, cao tối thiểu 44px, radius 8, weight 600.
- `.ui-button-primary`: teal đặc, chữ trắng.
- Danger: `.ui-button` + viền/chữ `--color-danger`, hover `--status-danger-bg`.
- Mọi trạng thái: default, hover, focus-visible, disabled, loading. Loading giữ nhãn hành động + “…” và disable.

### Fields

- `.ui-field`: width 100%, min-height 44px, viền `--color-border-input`, radius 8, font 16px.
- Nhãn nằm trên field; lỗi ngay dưới field, `role="alert"`; hint dưới nhãn.
- Email/code/username: `spellCheck={false}`; field không phải auth: `autoComplete="off"`.

### DataTable

- Component: `src/components/ui/data-table.tsx`.
- Header dính, chia dòng bằng border, sort có `aria-sort`, skeleton loading, error/retry, empty state, phân trang.
- Số căn phải + tabular-nums; text dài wrap/truncate, cell có `min-w-0`.
- Bảng admin dùng `minWidth` (50–60rem) để mobile cuộn ngang có chủ đích; có hint “Vuốt ngang…” dưới bảng.
- Row có `onRowClick` phải focus được và Enter/Space kích hoạt; vẫn có nút hành động riêng cho keyboard.
- Density: `default` 48px / `compact` 36px; đọc từ `admin_table_density`.

### Drawer / dialog

- Form tạo/sửa dùng `Drawer` (right, wide 720px) thay vì thay cả danh sách.
- Xác nhận thao tác nhạy cảm dùng dialog có lý do + mật khẩu quản trị (`AdminActionDialog`).
- Escape đóng; focus trap; trả focus về trigger; body không cuộn khi mở.
- Không dùng modal làm lựa chọn đầu tiên cho form thường.

### StatusTag

- Nhãn chữ, radius 8, padding 2/8, text 13, weight 500; không có chấm tròn trang trí.
- Variant: neutral/info/success/warning/danger/primary.

### Admin patterns

- `AdminPageHeader`: eyebrow teal, h1 28, mô tả 14 muted, action phải.
- `AdminPanel`: surface + viền + padding; header tùy chọn.
- `AdminAlert`: status pair, icon, role alert/status.
- Filter bar: panel compact, nhãn trên control, action Lọc + Xóa lọc.
- Master-detail cho vai trò: list trái, permission matrix phải; module label tiếng Việt; system role read-only.
- Audit: bảng + drawer chi tiết; export CSV qua dialog mật khẩu.
- Clinics: dữ liệu thật từ `/api/v1/clinics`; không mock; trạng thái qua `StatusTag`.
- Settings: chỉ preference/session thật; không hiển thị JWT/DB/maintenance khi không có API.

## Motion

- Chỉ chuyển động trạng thái: hover/focus 150ms, drawer 200ms, toast 150ms.
- Không orchestrate page-load; không animation trang trí.
- Tôn trọng `prefers-reduced-motion` và preference “Giảm chuyển động” của admin (class trên shell tắt transition/animation).

## Responsive

- Sidebar → drawer dưới 1024px; header gọn; action wrap.
- Bảng rộng cuộn ngang trong container, không làm tràn trang; có hint.
- Form drawer full height mobile; field ≥44px; không zoom iOS.
- Kiểm tra 390 và 1440.

## Accessibility

- WCAG 2.2 AA: keyboard, focus-visible, tương phản ≥4.5:1, status không chỉ màu.
- Skip link tới main; `aria-current` cho nav; `aria-busy` cho form; `role=status/alert` cho async.
- Icon-only có `aria-label`; icon trang trí `aria-hidden`.
- Heading hierarchy: một h1/trang, h2 cho section.
- Không `outline-none` nếu không thay focus; không bẫy focus ngoài drawer.

## Content rules

- Tiếng Việt, câu chủ động, nhãn cụ thể (“Lưu quyền hạn”, không “Tiếp tục”).
- Không bịa số liệu, khách hàng, benchmark, uptime, cấu hình server.
- Ngày/tiền/số dùng `formatDateTime`, `formatVND`, `Intl.NumberFormat("vi-VN")`.
- Trạng thái loading kết thúc bằng `…`.

## Admin surface notes

- Admin là phần mở rộng của hệ hiện hành, không phải visual world mới.
- `frontend/PRODUCT.md` giữ product truth; direction contract nằm ở `.impeccable/surfaces/src-app-admin.md`.
- Các trang admin đã thật: dashboard, users, roles, audit, clinics, settings; clinics dùng CRUD; settings dùng localStorage + session; không mock.
