# Đăng ký và đăng nhập cổng bệnh nhân

Bệnh nhân mở `/portal/register` để tạo tài khoản bằng **email và mật khẩu**, **Google** hoặc **Microsoft cá nhân**, rồi dùng lại nhà cung cấp đã chọn tại `/portal/login`. Hệ thống lưu định danh đã băm từ nhà cung cấp trong `patientPortalAccounts`. Tài khoản có thể tồn tại trước khi phòng khám cấp quyền xem hồ sơ.

## Quy trình tại phòng khám

1. Bệnh nhân chọn đăng ký với nhà cung cấp đã được cấu hình.
2. Nhân viên xác minh danh tính và cấp mã trong **Hồ sơ bệnh nhân → Quyền truy cập cổng bệnh nhân**.
3. Bệnh nhân nhập mã tại màn hình **Liên kết hồ sơ bệnh nhân**. Mỗi mã có hạn 15 phút và chỉ dùng một lần.
4. Khi đăng nhập lại, bệnh nhân đi thẳng vào sổ khám hoặc quay về luồng đặt lịch nếu đã mở từ nút **Đặt lịch khám**.

Liên kết nằm trong `patientPortalAccess` và được xác định theo hồ sơ, chi nhánh và tài khoản đã xác thực. API kiểm tra quyền này trước khi trả lịch hẹn hay toa thuốc. Nhân viên có thể thu hồi liên kết từ màn hình quyền truy cập. Bệnh nhân vẫn đăng nhập được vào tài khoản và cần mã mới để mở hồ sơ.

Người đã liên kết Google trước đây có thể đăng nhập lại bằng cùng tài khoản Google. Mã kích hoạt cũ vẫn mở được tại `/portal/activate`. Khu vực nhân viên và quản trị dùng tài khoản nội bộ như hiện tại. Mỗi liên kết hồ sơ hỗ trợ một tài khoản email, Google hoặc Microsoft. Khi đổi nhà cung cấp, dùng mã mới do phòng khám cấp cho tài khoản mới.

## Cấu hình local

### Google

1. Tạo OAuth client loại **Web application** trên Google Cloud.
2. Thêm `http://localhost:3000` vào **Authorized JavaScript origins**. Luồng Google dùng Google Identity Services trên trình duyệt. [Thiết lập Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
3. Đặt biến `PatientGoogle__ClientId` cho ASP.NET. Nếu chạy API bằng Docker Compose, đặt `PATIENT_GOOGLE_CLIENT_ID` trong cấu hình môi trường Compose.

### Microsoft cá nhân

1. Tạo App Registration trên Microsoft Entra, chọn loại tài khoản hỗ trợ tài khoản Microsoft cá nhân.
2. Thêm nền tảng **Web**, khai báo Redirect URI `http://localhost:3000/api/portal/microsoft/callback` và tạo client secret. Khi đưa lên máy chủ, thêm HTTPS callback tương ứng và cấu hình `PORTAL_ORIGIN` bằng địa chỉ công khai. [Luồng mã ủy quyền Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
3. Đặt `PatientMicrosoft__ClientId` cho ASP.NET. Thêm các biến sau vào `frontend/.env.local` trên máy của bạn.

```dotenv
PATIENT_MICROSOFT_CLIENT_ID=<application-client-id>
PATIENT_MICROSOFT_CLIENT_SECRET=<client-secret-value>
```

Docker Compose dùng `PATIENT_MICROSOFT_CLIENT_ID` và `PATIENT_MICROSOFT_CLIENT_SECRET` từ môi trường triển khai. Giá trị client ID bên Next.js và ASP.NET phải thuộc cùng một App Registration. Client secret chỉ cấp cho Next.js ở phía máy chủ.

Khởi động lại API và Next.js sau khi đổi cấu hình. Nút của từng nhà cung cấp xuất hiện khi cấu hình phía ứng dụng sẵn sàng. Có thể cấu hình một nhà cung cấp trước để chạy thử.

## Cách xác thực

API xác minh chữ ký, hạn, issuer, audience và nonce của ID token. Microsoft dùng authorization code với PKCE và state, sau đó Next.js gọi API để đổi thành phiên cổng bệnh nhân. Phiên ứng dụng nằm trong cookie HttpOnly. Google và Microsoft dùng cùng chính sách kiểm tra phạm vi hồ sơ. [Xác minh ID token Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) · [Issuer của tài khoản Microsoft cá nhân](https://login.microsoftonline.com/consumers/v2.0/.well-known/openid-configuration)
