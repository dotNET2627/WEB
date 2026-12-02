# Đối soát VietQR

## Quy trình ở quầy thu ngân

Mở **Hóa đơn → Đối soát VietQR**. Khi tích hợp được bật cho chi nhánh, mã QR dùng nội dung riêng dài 25 ký tự để nhận diện hóa đơn. Gửi nguyên nội dung đó khi thanh toán. Giao dịch ghi Có vào đúng tài khoản, có mã hóa đơn khớp và có số tiền trong công nợ sẽ tự ghi khoản thu chuyển khoản.

- Giao dịch đã ghi tay với đúng mã ngân hàng được ghép vào khoản thu cũ khi nhận được dữ liệu khớp. Mỗi mã ngân hàng chỉ ghi một khoản thu trên tài khoản nhận. Nếu ghi tay khi đã bật tích hợp, nhập mã giao dịch trên sao kê. Mã QR chỉ dùng để nhận diện hóa đơn.
- Giao dịch thiếu nội dung phù hợp, quá công nợ hoặc có dấu hiệu trùng với khoản thu cũ sẽ hiện ở **Cần đối soát**. Nhân viên mở hóa đơn tại đúng chi nhánh và chọn ghi khoản thu mới hoặc ghép khoản thu đã ghi. Nhập lý do để lưu vào nhật ký. Nếu số liệu lệch ở một khoản thu đã gắn, xử lý khoản thu gốc trước.
- Từng khoản thu dùng ngày ghi nhận trong ứng dụng cho báo cáo và chốt ca. Ngày ghi Có thực tế được lưu riêng trên bản ghi đối soát. Giữ collection `bankTransferReceipts` cùng hóa đơn khi sao lưu và khôi phục.

Các mã QR đã phát hành trước khi bật tích hợp có thể cần đối soát thủ công. Chi nhánh chưa cấu hình tài khoản nhận chuyên biệt tiếp tục dùng quy trình ghi nhận chuyển khoản hiện có.

## Cấu hình kênh nhận

Mỗi kênh có một chi nhánh và một tài khoản nhận. Khai báo trong cấu hình ASP.NET ở mục `TransferReconciliation:Channels` hoặc dùng các biến môi trường sau. Khi chạy Compose, truyền các biến này vào container API qua cấu hình triển khai.

| Biến môi trường của API | Giá trị |
| --- | --- |
| `TransferReconciliation__Channels__central__ClinicId` | GUID của chi nhánh trong ứng dụng |
| `TransferReconciliation__Channels__central__BankBin` | Mã ngân hàng gồm 6 chữ số |
| `TransferReconciliation__Channels__central__BankName` | Tên ngân hàng hiển thị khi in QR |
| `TransferReconciliation__Channels__central__AccountNumber` | Số tài khoản chỉ dùng cho chi nhánh này |
| `TransferReconciliation__Channels__central__AccountName` | Tên chủ tài khoản dùng trên QR |
| `TransferReconciliation__Channels__central__SigningKey` | Khóa bí mật ngẫu nhiên 32 byte, biểu diễn bằng 64 ký tự hex |

`central` là tên minh họa. Dùng tên gồm chữ hoặc số ASCII, gạch nối hoặc gạch dưới. Mỗi chi nhánh, tài khoản nhận và khóa chỉ thuộc một kênh. Cài khóa trong kho bí mật của hệ thống triển khai và của bộ chuyển tiếp sự kiện.

## Giao diện cho bộ chuyển tiếp sự kiện

Bộ chuyển tiếp xác thực tín hiệu từ dịch vụ đối soát đã chọn, lọc giao dịch ghi Có đã hoàn tất và gửi dữ liệu chuẩn hóa qua HTTPS tới `POST /api/v1/integrations/bank-transfers/{channel}`. API chấp nhận tối đa 16 KiB JSON. Đổi khóa và kiểm tra tín hiệu chính thức theo hợp đồng của dịch vụ đã chọn trước khi mở tự động thu tiền.

| Trường JSON | Dữ liệu |
| --- | --- |
| `bankBin`, `accountNumber` | Ngân hàng và số tài khoản nhận phải khớp cấu hình của kênh |
| `reference` | Mã giao dịch bền vững trên sao kê. Giữ nguyên giữa các lần gửi lại và dùng cùng mã khi ghi tay |
| `amount`, `currency` | Số tiền ghi Có nguyên đồng, dương, với `currency` bằng `VND` |
| `memo` | Nội dung chuyển khoản khớp mã trên QR để tự ghép, hoặc nội dung sao kê để thu ngân đối soát |
| `bankPaidAt` | Thời điểm ghi Có ISO 8601 có múi giờ |

- `X-Transfer-Timestamp` chứa giây Unix tại thời điểm gửi, trong khoảng 5 phút so với máy chủ.
- `X-Transfer-Signature` chứa HMAC-SHA256 dạng hex, dùng khóa giải mã từ hex. Tính trên tên kênh UTF-8, một byte xuống dòng LF, dấu thời gian dạng văn bản, một byte LF rồi toàn bộ byte JSON gốc.
- API trả HTTP 200 cho giao dịch hợp lệ đã lưu, gồm trạng thái `Applied`, `Matched` hoặc `NeedsReview`. Khi gửi lại nguyên giao dịch, hệ thống trả bản ghi đã có. Nếu gửi lại sau 5 phút, ký lại cùng nội dung với dấu thời gian mới. HTTP 409 báo cùng mã giao dịch có dữ liệu khác.
- Nhật ký `bank_transfer.receive` và `bank_transfer.resolve` theo dõi việc nhận và xử lý. Ứng dụng ghi nhật ký, bản ghi đối soát và khoản thu trong cùng giao dịch MongoDB.

Để kiểm chứng trước khi vận hành, dùng giao dịch tổng hợp ở môi trường riêng để thử chữ ký sai, gửi trùng, ghi tay đồng thời, sai chi nhánh và giao dịch cần xử lý. Việc kiểm thử luồng qua ngân hàng thật cần dịch vụ và tài khoản thử nghiệm do phòng khám cung cấp.
