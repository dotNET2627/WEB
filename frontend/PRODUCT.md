# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **SuperAdmin / chủ chuỗi** là người dùng chính của `/admin`: quản trị nhân sự, vai trò, chi nhánh, nhật ký kiểm toán và sức khỏe vận hành toàn chuỗi.
- **Nhân viên phòng khám** (lễ tân, bác sĩ, quản lý chi nhánh) dùng dashboard nhân viên riêng, không phải người dùng chính của khu quản trị.
- **Bệnh nhân** dùng cổng portal riêng.

## Product Purpose

Phần mềm quản lý phòng khám nha khoa đa chi nhánh: lịch hẹn, hồ sơ bệnh nhân, phác đồ điều trị, đơn thuốc, hóa đơn, kho, nhân sự và phân quyền.

Khu quản trị tồn tại để SuperAdmin giữ hệ thống vận hành an toàn: cấp đúng quyền, quản lý chi nhánh và kiểm tra dấu vết thay đổi. Thành công là thao tác nhanh, ít lỗi, dữ liệu không rò rỉ giữa các chi nhánh.

## Positioning

Một hệ thống vận hành nha khoa nhiều chi nhánh với cách ly dữ liệu theo `clinicId` và mọi thao tác quản trị nhạy cảm đều có xác nhận + audit. Không phải bộ công cụ quản trị chung chung; quyền và dấu vết là phần của sản phẩm.

## Operating Context

- SuperAdmin đăng nhập `/admin`; `AdminGuard` chặn vai trò khác.
- Thao tác quản trị nhạy cảm yêu cầu nhập lại mật khẩu quản trị (`X-Admin-Password`) và lý do thay đổi.
- Dữ liệu vận hành (lịch hẹn, hóa đơn, kho, bệnh án) gắn `clinicId`; khu quản trị nhìn toàn chuỗi, nhưng không được làm lộ dữ liệu chi nhánh.
- Giao diện tiếng Việt, mật độ bảng cao, người dùng quen thao tác bàn phím.
- Ngày 2026-12-12: hai trang `clinics` và `settings` đang là mock cứng. Quyết định là thay bằng dữ liệu/thao tác thật từ API hiện có, không giữ màn hình giả.

## Capabilities and Constraints

- Next.js 16 App Router, React 19, Tailwind CSS v4, token CSS tại `src/styles/tokens.css`; không dùng shadcn/Radix.
- API quản trị hiện có:
  - `/api/v1/admin/users`, `/api/v1/admin/staff-clinics`
  - `/api/v1/admin/roles`
  - `/api/v1/admin/audit-logs`, `/security-alerts`, `/export`
  - `/api/v1/admin/dashboard/summary`
  - `/api/v1/clinics` (danh sách, tạo, sửa, xóa)
- **Không có API cấu hình hệ thống** cho JWT TTL, connection string hay maintenance mode. Không được hiển thị hoặc lưu giả các giá trị này.
- `clinics` có thể làm thật bằng API CRUD hiện có; `settings` chỉ giữ các preference thật của trình duyệt (mật độ bảng, cỡ trang, phiên hiện tại) và liên kết đổi mật khẩu.
- Các thao tác phá hủy cần lý do + mật khẩu quản trị.

## Brand Commitments

- Tên hiển thị: `Dental Care` (`src/config/site.ts`).
- Primary teal `#0E6B6B`, hover `#0A5353`, primary-soft `#EAF5F3`; radius 8px; system font stack.
- Trạng thái dùng cặp token `--status-*`; không dùng chấm màu trang trí.
- Ngôn ngữ giao diện tiếng Việt.

## Evidence on Hand

- API thật và UI code trong `frontend/src`; `tokens.css` là nguồn token hiện hành.
- Chỉ hai trang admin `clinics` và `settings` là mock. Không có testimonial, benchmark, logo khách hàng hay ảnh stock trong repo; không được bịa.

## Product Principles

1. Cách ly dữ liệu chi nhánh là bất khả nhượng.
2. Mọi thao tác quản trị nhạy cảm đều có xác nhận rõ ràng và audit.
3. Tốc độ thao tác trước trang trí: bảng dày, dễ quét, hỗ trợ bàn phím.
4. Chỉ hiển thị thứ có thật; xóa hoặc gắn nhãn rõ phần chưa hoàn thiện.
5. Khu quản trị là một phần của cùng sản phẩm, không phải template riêng.

## Accessibility & Inclusion

- Mục tiêu WCAG 2.2 AA: thao tác được bằng bàn phím, focus thấy rõ, tương phản chữ ≥ 4.5:1, trạng thái không chỉ dựa vào màu, tôn trọng reduced-motion.
