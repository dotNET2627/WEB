# Hướng dẫn thiết lập Server Staging 0đ (Self-Hosted Runner + Docker + Cloudflare Tunnel)

Pipeline CI/CD trong [.github/workflows/ci.yml](../../.github/workflows/ci.yml) được thiết kế để chạy hoàn toàn **miễn phí (0đ)**:
- **Backend & Frontend CI (`backend-ci`, `frontend-ci`, `docker-smoke-test`)**: chạy trên `ubuntu-latest` của GitHub Actions (miễn phí không giới hạn cho repo Public).
- **Deploy Staging (`deploy-staging`)**: tự động chạy khi mở hoặc cập nhật **Pull Request** nhắm vào nhánh `main` hoặc `develop` (chỉ áp dụng cho PR nội bộ trong cùng repo để đảm bảo an toàn cho repo Public).
- **HTTPS miễn phí**: Docker Compose dựng toàn bộ stack (`mongo` + `redis` + `api` + `frontend` + `proxy` Nginx) và tự bật `cloudflare/cloudflared` Quick Tunnel, sau đó **tự động bình luận link `https://...trycloudflare.com` thẳng vào Pull Request**.

---

## Bước 1: Chuẩn bị máy chạy Staging (PC / Laptop / Mini PC)

1. Cài đặt **Docker Desktop** (Windows/macOS) hoặc **Docker Engine + Docker Compose plugin** (Ubuntu/WSL2). Đảm bảo Docker đang chạy.
2. Nếu dùng Windows, cài sẵn **Git for Windows** (có sẵn `bash`, hầu hết máy dev đã có sẵn).
3. Kiểm tra port mặc định `8080` đang trống (hoặc đổi sang port khác qua GitHub Variable `STAGING_HTTP_PORT`).

---

## Bước 2: Cài đặt GitHub Self-Hosted Runner (khoảng 3 phút)

1. Mở repo trên GitHub → vào **Settings** → **Actions** → **Runners** → bấm **New self-hosted runner**.
2. Chọn hệ điều hành của máy làm Staging (**Windows** hoặc **Linux**).
3. Chạy các lệnh GitHub hiển thị để tải, giải nén và cấu hình runner (`./config.cmd` hoặc `./config.sh`).
4. Khởi chạy runner (`./run.cmd` hoặc `./run.sh`, hoặc cài chạy ngầm như service).
5. Khi trạng thái trên GitHub chuyển sang **Idle** (xanh lá) là hoàn tất.

---

## Bước 3: Cấu hình GitHub Secrets (Tùy chọn nhưng khuyến nghị)

Vào **Settings** → **Secrets and variables** → **Actions** trên GitHub Repo:

- **Secrets (tab Secrets):**
  - `STAGING_MONGO_ROOT_PASSWORD`: Mật khẩu root MongoDB cho môi trường Staging
  - `STAGING_REDIS_PASSWORD`: Mật khẩu Redis cho môi trường Staging
  - `STAGING_JWT_SECRET_KEY`: Chuỗi bí mật ký JWT (tối thiểu 32 ký tự)
- **Variables (tab Variables):**
  - `STAGING_HTTP_PORT`: Port Nginx proxy trên máy Staging (mặc định `8080` nếu không tạo biến này)

*(Nếu chưa tạo 3 Secrets trên, script [infra/scripts/deploy-staging.sh](../../infra/scripts/deploy-staging.sh) vẫn tự sinh giá trị mặc định dành cho Staging thử nghiệm để pipeline chạy được ngay).*

---

## Bước 4: Kiểm thử nhanh Docker Staging tại máy (tuỳ chọn)

Bạn có thể thử khởi chạy trước ngay trên máy bằng file mẫu:

```bash
cp .env.staging.example .env.staging
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build
docker logs dental_staging_tunnel
```

Để tắt toàn bộ môi trường Staging khi không dùng:

```bash
docker compose -f docker-compose.staging.yml down
```
