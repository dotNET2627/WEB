# Đăng ký và đăng nhập cổng bệnh nhân

Bệnh nhân mở `/portal/register` để tạo tài khoản bằng **email và mật khẩu** hoặc **Google**, rồi dùng lại nhà cung cấp đã chọn tại `/portal/login`. Hệ thống lưu định danh đã băm từ nhà cung cấp trong `patientPortalAccounts`. Tài khoản mới có thể tự tạo hồ sơ Pending ngay sau khi đăng nhập; mã kích hoạt chỉ còn dùng để mở hồ sơ đã có tại phòng khám.

## Quy trình tại phòng khám

1. Bệnh nhân chọn đăng ký với nhà cung cấp đã được cấu hình.
2. Nhân viên xác minh danh tính và cấp mã trong **Hồ sơ bệnh nhân → Quyền truy cập cổng bệnh nhân**.
3. Bệnh nhân nhập mã tại màn hình **Liên kết hồ sơ bệnh nhân**. Mỗi mã có hạn 15 phút và chỉ dùng một lần.
4. Khi đăng nhập lại, bệnh nhân đi thẳng vào sổ khám hoặc quay về luồng đặt lịch nếu đã mở từ nút **Đặt lịch khám**.

Liên kết nằm trong `patientPortalAccess` và được xác định theo hồ sơ, chi nhánh và tài khoản đã xác thực. API kiểm tra quyền này trước khi trả lịch hẹn hay toa thuốc. Nhân viên có thể thu hồi liên kết từ màn hình quyền truy cập. Bệnh nhân vẫn đăng nhập được vào tài khoản và cần mã mới để mở hồ sơ.

Người đã liên kết Google trước đây có thể đăng nhập lại bằng cùng tài khoản Google. Mã kích hoạt cũ vẫn mở được tại `/portal/activate`. Khu vực nhân viên và quản trị dùng tài khoản nội bộ như hiện tại. Một tài khoản email hoặc Google có thể liên kết nhiều hồ sơ ở nhiều chi nhánh; API xác định hồ sơ qua header `X-Patient-Id` và trả `409 portal.profile_required` khi tài khoản có nhiều hồ sơ mà chưa chọn. Giao diện chọn hồ sơ sẽ được bổ sung ở giai đoạn tiếp theo.

## Cấu hình local

### Google

1. Tạo OAuth client loại **Web application** trên Google Cloud.
2. Thêm `http://localhost` và origin có cổng frontend đang mở vào **Authorized JavaScript origins**, ví dụ `http://localhost:3002`. Có thể khai báo thêm `http://localhost:3000` và `http://localhost:3001` để dùng khi cổng thay đổi. Luồng Google dùng Google Identity Services trên trình duyệt và nhận kết quả qua JavaScript callback, nên không cần khai báo redirect URI cho luồng này. [Thiết lập Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
3. Đặt biến `PatientGoogle__ClientId` cho ASP.NET. Nếu chạy API bằng Docker Compose, đặt `PATIENT_GOOGLE_CLIENT_ID` trong cấu hình môi trường Compose.

Khởi động lại API và Next.js sau khi đổi cấu hình. Nút Google luôn cho phép bấm để thử kết nối hoặc thử lại khi có lỗi; khi thư viện Google tải thất bại, bấm nút sẽ tải lại trang. Nút chỉ tạm khóa trong lúc xác minh tài khoản. Nếu thiếu Client ID, ứng dụng hiển thị lỗi cấu hình bên dưới nút.

## Cách xác thực

API xác minh chữ ký, hạn, issuer, audience và nonce của ID token Google. Phiên ứng dụng nằm trong cookie HttpOnly. Google và email dùng cùng chính sách kiểm tra phạm vi hồ sơ. [Xác minh ID token Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)

Đăng nhập Microsoft đã được gỡ khỏi giao diện và các endpoint. Giá trị provider và trường liên kết cũ được giữ trong mô hình lưu trữ để đọc dữ liệu MongoDB hiện có; ứng dụng từ chối tạo và xác thực phiên Microsoft.
