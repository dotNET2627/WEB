# Sao lưu và khôi phục dữ liệu phòng khám

Mỗi bản sao lưu gồm archive MongoDB của `DentalManagement` và các tệp trong volume `medical_images`. MongoDB giữ metadata và khóa tệp. Giữ hai archive cùng thời điểm để API có thể mở lại phim của bệnh nhân.

## Sao lưu từ Docker Compose

Chạy trong Bash tại thư mục dự án trên máy nguồn. Tạm dừng các tiến trình ghi trong suốt thời gian chụp dữ liệu. Hàm `dental_compose` phải dùng tên project và các tệp Compose của dịch vụ đang chạy. Nếu triển khai cùng địa chỉ HTTPS, thêm `-f docker-compose.production.yml`. Chọn thư mục sao lưu riêng và lưu archive vào nơi đã cấu hình mã hóa, giới hạn người đọc.

```bash
set -eu
umask 077
dental_backup_dir="$(mktemp -d)"
dental_compose() { docker compose -f docker-compose.yml "$@"; }

dental_compose stop api
trap 'dental_compose start api' EXIT

dental_compose exec -T mongo sh -ec '
  mongodump --host 127.0.0.1 --username "$MONGO_INITDB_ROOT_USERNAME" \
    --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin \
    --db DentalManagement --archive --gzip
' > "$dental_backup_dir/dental-mongo.archive.gz"

dental_compose run --rm --no-deps -T --user root --entrypoint sh api -ec '
  tar -czf - -C /app/storage/medical-images .
' > "$dental_backup_dir/medical-images.tar.gz"
(
  cd "$dental_backup_dir"
  sha256sum dental-mongo.archive.gz medical-images.tar.gz > SHA256SUMS
)

dental_compose start api
trap - EXIT
printf '%s\n' "$dental_backup_dir"
```

Lưu cùng bộ archive mã commit đang chạy, phiên bản MongoDB và thời gian chụp theo UTC. Thiết lập chu kỳ lưu giữ trên nơi lưu trữ của phòng khám. [Tài liệu mongodump của MongoDB](https://www.mongodb.com/docs/database-tools/mongodump/)

## Diễn tập khôi phục

Chuẩn bị máy hoặc VM riêng với project Compose, volume và tệp môi trường dành cho khôi phục. Dùng phiên bản ứng dụng tương ứng với bản sao lưu trong lần diễn tập đầu, tạo khóa JWT mới và để Redis bắt đầu với dữ liệu trống. Chạy các lệnh sau từ thư mục dự án trên máy đích.

```bash
set -eu
dental_backup_dir="/duong-dan-tuyet-doi/toi/bo-sao-luu"
dental_compose() { docker compose -p dental-recovery -f docker-compose.yml "$@"; }
( cd "$dental_backup_dir" && sha256sum -c SHA256SUMS )

dental_compose up -d --wait mongo redis
dental_compose run --rm -T mongo-rs-init
dental_compose exec -T mongo sh -ec '
  mongosh --host 127.0.0.1 --quiet --username "$MONGO_INITDB_ROOT_USERNAME" \
    --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin \
    --eval "quit(db.getSiblingDB(\"DentalManagement\").getCollectionNames().length === 0 ? 0 : 1)" </dev/null
  mongorestore --host 127.0.0.1 --username "$MONGO_INITDB_ROOT_USERNAME" \
    --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin \
    --archive --gzip --nsInclude="DentalManagement.*" \
    --nsExclude="DentalManagement.refresh_tokens" \
    --nsExclude="DentalManagement.patientPortalAccess" \
    --nsExclude="DentalManagement.patientPortalGoogleChallenges" \
    --nsExclude="DentalManagement.patientOtpChallenges" --stopOnError
' < "$dental_backup_dir/dental-mongo.archive.gz"

dental_compose build api
dental_compose run --rm --no-deps -T --user root --entrypoint sh \
  --volume "$dental_backup_dir:/recovery:ro" api -ec '
    target=/app/storage/medical-images
    test -z "$(ls -A "$target")"
    tar -xzf /recovery/medical-images.tar.gz -C "$target"
    chown -R app:app "$target"
  '

dental_compose up -d api
```

Nếu dùng cấu hình cùng địa chỉ HTTPS, thêm `-f docker-compose.production.yml` vào hàm trên và dùng `dental_compose up -d api frontend gateway` ở bước cuối.

Nếu quy trình dừng giữa chừng, chạy lại với project Compose và volume khôi phục mới, dùng bộ archive đã kiểm tra SHA-256.

Nhân viên cần đăng nhập lại và phòng khám cần cấp mã kích hoạt mới cho bệnh nhân sau khi khôi phục. Bệnh nhân liên kết lại Google hoặc OTP bằng mã mới nếu muốn dùng các phương thức này. Bước khôi phục giữ lịch sử nghiệp vụ và bỏ qua các collection cấp quyền cổng bệnh nhân, phiên đăng nhập và yêu cầu xác thực từ máy nguồn. [Tài liệu mongorestore của MongoDB](https://www.mongodb.com/docs/database-tools/mongorestore/)

## Kiểm tra sau khi khôi phục

1. Gọi `/health/live` và `/health` trên API mới. Kiểm tra cả hai trả HTTP 200.
2. Đối chiếu số document và index với máy nguồn cho các collection nghiệp vụ.
3. Đăng nhập và kiểm tra đúng chi nhánh. Mở hồ sơ, lịch hẹn, đơn thuốc, nhật ký quản trị và ít nhất một tệp ảnh từ API. So sánh SHA-256 của tệp tải về với tệp gốc.
4. Kiểm tra refresh token, phiên và mã kích hoạt bệnh nhân từ bản nguồn đều bị từ chối. Đăng nhập nhân viên và cấp mã bệnh nhân mới phải thành công.
5. Kiểm tra khoản thu và biên nhận ngân hàng đã áp dụng. Trên môi trường thử, gửi lại cùng sự kiện VietQR với chữ ký mới và kiểm tra hóa đơn chỉ giữ một khoản thu. Đối chiếu sao kê từ thời điểm của bản sao lưu đến lúc chuyển sang máy mới để phát hiện các giao dịch phát sinh sau khi sao lưu.
6. Ghi ngày diễn tập và thời gian khôi phục. Chỉ chuyển truy cập người dùng sang hệ thống đã qua các bước kiểm tra.

## Kiểm thử tích hợp bằng dữ liệu giả lập

`tests/integration/recovery-flow.mjs` dùng Node.js 24 để gọi hai API Production cách ly qua loopback. Tạo quản trị viên thử `qa-admin@example.test` trên máy nguồn, tạo một chi nhánh thử và cấu hình kênh VietQR `qa` cho GUID của chi nhánh. Kênh giả lập dùng BIN `970436`, tài khoản `0000000123` và khóa ký thử 64 ký tự hex. Dùng cùng cấu hình kênh trên máy khôi phục. [Cấu hình kênh đối soát](VIETQR_RECONCILIATION.md#cấu-hình-kênh-nhận)

1. Đặt `DENTAL_RELEASE_ADMIN_PASSWORD`, `DENTAL_RECOVERY_CLINIC_ID`, `DENTAL_TRANSFER_SMOKE_KEY` và `DENTAL_RECOVERY_STATE`. Giá trị cuối là đường dẫn tuyệt đối đến một tệp chưa tồn tại trong thư mục thử riêng. Tệp này giữ phiên thử và mã kích hoạt để kiểm tra việc vô hiệu hóa sau khôi phục.
2. Trỏ `DENTAL_RECOVERY_URL` tới API nguồn, chạy `node tests/integration/recovery-flow.mjs prepare`, rồi sao lưu và khôi phục vào MongoDB và volume ảnh riêng.
3. Trỏ `DENTAL_RECOVERY_URL` tới API đã khôi phục và chạy `node tests/integration/recovery-flow.mjs verify`. Xóa tệp trạng thái sau khi thử xong.

Lần diễn tập trên hai project Docker Compose cách ly đã kiểm tra checksum của cả hai archive và đối chiếu 15 collection nghiệp vụ theo số document và index. Bốn collection xác thực có dữ liệu ở bản nguồn đều được bỏ qua. Qua HTTPS, API sau khôi phục từ chối phiên và mã kích hoạt cũ, chấp nhận phiên mới, trả ảnh DICOM có cùng SHA-256 và giữ nguyên một khoản thu cùng biên nhận khi nhận lại sự kiện VietQR.
