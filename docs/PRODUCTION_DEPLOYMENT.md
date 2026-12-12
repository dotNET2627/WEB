# Triển khai production cùng địa chỉ HTTPS

Docker Compose dùng MongoDB replica set, Redis, ASP.NET API, Next.js và Caddy. Caddy lắng nghe HTTP và HTTPS. Trình duyệt gọi API qua cùng tên miền với giao diện. Next.js gọi ASP.NET qua mạng nội bộ để xử lý phiên cổng bệnh nhân. [Caddy Automatic HTTPS](https://caddyserver.com/docs/automatic-https)

| Đường dẫn | Tiến trình xử lý |
| --- | --- |
| `/api/v1`, `/api/v1/*`, `/health`, `/health/live` | ASP.NET API |
| `/api/portal/*`, `/api/auth/patient/*`, các trang web và tài nguyên `/_next/*` | Next.js |

## Chuẩn bị trên máy chủ đích

1. Trỏ tên miền của phòng khám tới máy chủ và cho Caddy nhận lưu lượng trên cổng 80 và 443. Đặt `DENTAL_PUBLIC_HOST` thành tên miền, ví dụ `nhakhoa.example.com`. Caddy dùng tên miền này để cấp và gia hạn chứng chỉ.
2. Tạo tệp `.env` từ `.env.example`. Đặt ba giá trị riêng cho `MONGO_ROOT_PASSWORD`, `REDIS_PASSWORD` và `JWT_SECRET_KEY`. Có thể dùng `openssl rand -hex 32` riêng cho từng giá trị. Giữ tệp `.env` ở nơi chỉ người quản trị máy chủ có quyền đọc.
3. Tạo keyfile MongoDB riêng cho replica set ở thư mục bí mật ngoài repo. Có thể dùng `openssl rand -base64 756` để tạo nội dung rồi đặt quyền `600`. Đặt `DENTAL_MONGO_KEYFILE` thành đường dẫn tuyệt đối đến tệp đó. Giữ keyfile hiện hành khi tái sử dụng một replica set có dữ liệu.
4. Đặt `BOOTSTRAP_ADMIN_EMAIL` và `BOOTSTRAP_ADMIN_PASSWORD` để tạo quản trị viên đầu tiên. Sau khi xác nhận đăng nhập được và tạo chi nhánh, gỡ hai giá trị bootstrap. Nếu chuyển từ môi trường có dữ liệu thật, chuẩn bị bản sao lưu và đối chiếu trước. [Sao lưu và khôi phục](BACKUP_AND_RECOVERY.md) · [Chuẩn bị di trú](DATABASE_MIGRATION_SQL_TO_MONGODB.md#6-chuẩn-bị-chuyển-dữ-liệu-cũ-nếu-phòng-khám-có-dữ-liệu-nguồn)

## Khởi chạy

```bash
docker compose -f docker-compose.yml -f docker-compose.production.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.production.yml up --build -d
```

Dùng cùng tên project Compose khi nâng cấp hoặc sao lưu. Giữ các volume `mongo_data`, `redis_data`, `medical_images`, `gateway_data` và `gateway_config`. Khi diễn tập khôi phục, dùng project Compose và volume riêng trên máy đích.

Compose cấp IP động từ `172.31.227.128/25` và dành `172.31.227.2` cho Caddy. Nếu subnet mặc định `172.31.227.0/24` đã được sử dụng, đặt `DENTAL_NETWORK_SUBNET`, `DENTAL_NETWORK_IP_RANGE` và `DENTAL_PROXY_IP` cùng nhau. Dải động phải nằm trong subnet mới. IP của Caddy phải nằm trong subnet và ngoài dải động. ASP.NET chỉ nhận thông tin địa chỉ khách từ IP proxy đã cấu hình. [Forwarded Headers trong ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer)

Image Next.js dùng chế độ standalone. Trình duyệt gọi đường dẫn API tương đối. Bộ định tuyến Caddy chuyển `/api/v1` đến ASP.NET, còn `PORTAL_API_BASE_URL` trỏ các yêu cầu cổng bệnh nhân từ Next.js đến API nội bộ. [Next.js standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)

## Nghiệm thu

- Kiểm tra chứng chỉ, chuyển hướng HTTP sang HTTPS, `/health/live` và `/health`. Trên `/health`, trạng thái `healthy` xác nhận API đọc được MongoDB primary và Redis.
- Đăng nhập nhân viên, chọn chi nhánh rồi tải lại trang. Tạo một hồ sơ thử nghiệm ở chi nhánh thử nghiệm, cấp mã kích hoạt và mở cổng bệnh nhân trong cửa sổ riêng. Đăng ký một tài khoản mới, tạo hồ sơ Pending, đặt lịch; sau đó nhân viên xác minh và kiểm tra mã BN xuất hiện. Kiểm tra giới hạn hồ sơ và khả năng thu hồi phiên.
- Diễn tập sao lưu và khôi phục từ bộ dữ liệu được phép dùng. Đối chiếu hồ sơ, hóa đơn, tồn kho, bản ghi đối soát và mã băm của tệp ảnh. Chỉ chạy di trú nếu phòng khám có bản xuất dữ liệu cũ.
- Khi triển khai Google, điền OAuth Client ID và xác nhận với một tài khoản thử nghiệm trên origin thật. Với OTP SMS, cấu hình bộ chuyển tiếp do phòng khám chọn và nhận một mã trên số thử đã được phép dùng. Với VietQR, truyền cấu hình kênh qua `.env.api` hoặc `DENTAL_API_ENV_FILE`, rồi kiểm tra một giao dịch thử được xác thực, được ghi đúng một lần và được gắn đúng chi nhánh. [Google trong cổng bệnh nhân](../README.md#bật-đăng-nhập-bằng-google) · [OTP SMS](PATIENT_OTP.md) · [Đối soát VietQR](VIETQR_RECONCILIATION.md)

CI có bài kiểm tra Compose riêng cho HTTPS, định tuyến, tài nguyên Next.js, phiên làm việc, quyền truy cập và lưu trữ DICOM bằng dữ liệu giả lập. Các lần gọi dịch vụ thật dùng cấu hình thử nghiệm của phòng khám trong bước nghiệm thu trên máy chủ đích.
