# Đăng nhập bằng OTP SMS

## Liên kết số điện thoại với hồ sơ

1. Nhân viên kiểm tra danh tính bệnh nhân và số điện thoại trên hồ sơ, sau đó cấp mã kích hoạt trong **Bệnh nhân → hồ sơ → Cổng bệnh nhân**.
2. Bệnh nhân dùng mã và chọn **Mở hồ sơ và liên kết số điện thoại**. Trong 10 phút, chọn **Gửi mã đến số trên hồ sơ** rồi nhập mã SMS. Mỗi số điện thoại liên kết với một hồ sơ.
3. Lần sau, nhập số đã liên kết ở `/portal/login`. Mã có 6 chữ số, dùng một lần trong 5 phút. Hệ thống giới hạn 5 lần nhập, cách ít nhất 60 giây giữa hai lần yêu cầu và tối đa 3 yêu cầu mỗi 15 phút cho một số điện thoại.

Đổi số trên hồ sơ sẽ gỡ liên kết OTP và thu hồi phiên đang mở bằng OTP. Cấp mã kích hoạt mới hoặc thu hồi quyền sẽ gỡ các liên kết đăng nhập trước đó. Nhân viên có quyền cấp lại mã sau khi kiểm tra hồ sơ.

## Cấu hình bộ chuyển tiếp SMS

Đặt các biến sau cho tiến trình ASP.NET. Nếu chạy Docker Compose, đặt biến tương ứng trong cấu hình triển khai của Compose. Dùng khóa bí mật riêng cho từng môi trường và giữ nguyên khóa OTP trong suốt thời gian dùng các liên kết đã tạo.

| ASP.NET | Docker Compose | Giá trị |
| --- | --- | --- |
| `PatientOtp__RelayUrl` | `PATIENT_OTP_RELAY_URL` | URL HTTPS nhận yêu cầu gửi SMS |
| `PatientOtp__RelayToken` | `PATIENT_OTP_RELAY_TOKEN` | Token truy cập của API vào bộ chuyển tiếp |
| `PatientOtp__CodeKey` | `PATIENT_OTP_CODE_KEY` | Khóa ngẫu nhiên 32 byte dạng hex |

Để trống cả ba biến khi chưa kết nối bộ chuyển tiếp. Nếu thay khóa OTP, cấp mã kích hoạt và liên kết lại cho các hồ sơ cần đăng nhập bằng SMS.

Bộ chuyển tiếp nhận `POST` JSON với header `Authorization: Bearer …` và `Idempotency-Key`. Mỗi yêu cầu có các trường sau.

| Trường | Dữ liệu |
| --- | --- |
| `to` | Số điện thoại chuẩn quốc tế, bắt đầu bằng `+84` |
| `code` | Mã 6 chữ số, gửi bằng mẫu tin nhắn xác thực của phòng khám |
| `expiresAt` | Thời điểm hết hạn UTC |
| `requestId` | Mã yêu cầu trùng với `Idempotency-Key` |

Trả HTTP 2xx khi đã nhận yêu cầu gửi. Worker có thể thử lại tối đa 3 lần với cùng mã yêu cầu. Bộ chuyển tiếp bỏ qua yêu cầu đã xử lý hoặc đã hết hạn và chuyển tiếp qua nhà cung cấp SMS do phòng khám chọn. Giữ số điện thoại, mã và token ngoài log. Xác nhận mẫu tin nhắn và luồng nhận SMS thật trên môi trường đích trước khi mở cho bệnh nhân.

## Dữ liệu và kiểm thử

MongoDB giữ giới hạn gửi, yêu cầu và phiên. Mã SMS được tạo từ giá trị băm của yêu cầu và khóa bí mật khi gửi hoặc xác thực. Cổng đăng nhập trả cùng thông báo tiếp nhận cho số đã liên kết và số chưa liên kết. Cookie HttpOnly riêng xác định yêu cầu sẽ được xác thực trên trình duyệt. Kiểm thử với bộ chuyển tiếp thử nghiệm trên loopback chỉ dùng cấu hình Development.

Trong môi trường kiểm thử riêng, chạy `node tests/integration/fixtures/otp-relay.mjs` với `DENTAL_OTP_RELAY_PORT` và `DENTAL_OTP_RELAY_TOKEN` bắt đầu bằng `synthetic-`. Trỏ `PatientOtp__RelayUrl` tới đường dẫn `/sms` của bộ ghi nhận cục bộ và dùng cùng token cho API. Sau khi API sẵn sàng, chạy `node tests/integration/patient-otp-flow.mjs` với `DENTAL_SMOKE_URL`, `DENTAL_OTP_TEST_RELAY_URL` và token thử nghiệm. Bộ kiểm thử có bước chờ đủ thời hạn để kiểm tra mã hết hiệu lực.
