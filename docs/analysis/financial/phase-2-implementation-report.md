# Phase 2 – Financial Dashboard Implementation Report

## 1. Thành phần đã triển khai

### Backend
- **Query & Validation**:
  - `GetFinancialDashboardQuery` (`src/DentalManagement.Application/Reports/FinancialDashboard/GetFinancialDashboardQuery.cs`)
  - `FinancialDashboardValidator` (`src/DentalManagement.Application/Reports/FinancialDashboard/FinancialDashboardValidator.cs`): kiểm tra `ClinicId`, `Preset` (`today`, `last7days`, `thisMonth`, `lastMonth`, `thisYear`, `custom`), bắt buộc `From`/`To` khi `preset = custom`, và `From <= To`.
- **Handler**:
  - `GetFinancialDashboardHandler` (`src/DentalManagement.Application/Reports/FinancialDashboard/GetFinancialDashboardHandler.cs`): tổng hợp doanh thu hóa đơn, thực thu, chi phí hoạt động, dòng tiền ròng, công nợ hiện tại, so sánh kỳ trước, chuỗi thời gian cho biểu đồ và cơ cấu chi phí theo danh mục.
- **DTO**:
  - `FinancialDashboardDto`, `FinancialChartDataPoint`, `ExpenseCategoryBreakdownDto` (`src/DentalManagement.Application/Reports/FinancialDashboard/FinancialDashboardDto.cs`): đã loại bỏ `CollectionRate` chưa xác minh công thức nghiệp vụ.
- **DI & API Endpoint**:
  - Đăng ký `IQueryHandler<GetFinancialDashboardQuery, Result<FinancialDashboardDto>>` trong `src/DentalManagement.Application/DependencyInjection/ServiceCollectionExtensions.cs`.
  - Bổ sung endpoint `GET /api/v1/reports/financial-dashboard` trong `src/DentalManagement.Api/Endpoints/ReportEndpoints.cs` với `.RequireClinic()` và `.RequireAuthorization(DefaultPermissions.System.ViewReports)`.
- **Unit Tests**:
  - `tests/DentalManagement.Application.Tests/FinancialDashboardTests.cs` (8 test cases).

### Frontend
- **Types & Service**:
  - Cập nhật `frontend/src/types/report.ts` với `FinancialDashboardDto`, `FinancialDashboardPreset`, `FinancialChartDataPoint`, `ExpenseCategoryBreakdownDto`.
  - Cập nhật `frontend/src/services/report-service.ts` với `getFinancialDashboard(...)`.
- **UI & Charts**:
  - Tạo `frontend/src/features/reports/FinancialDashboardCharts.tsx`: 5 KPI cards (Doanh thu hóa đơn, Thực thu + % kỳ trước, Tổng chi phí + % kỳ trước, Dòng tiền ròng + % kỳ trước, Công nợ hiện tại), biểu đồ cột `Doanh thu – Chi phí – Dòng tiền ròng` (Recharts), và biểu đồ tròn `Cơ cấu chi phí theo danh mục`.
  - Cập nhật `frontend/src/features/reports/FinancialReportView.tsx`: bổ sung đầy đủ 6 bộ lọc thời gian (`today`, `last7days`, `thisMonth`, `lastMonth`, `thisYear`, `custom`), gọi song song `getFinancialDashboard` và `getFinancialReport`, giữ nguyên các bảng chi tiết giao dịch, hóa đơn và công nợ.

## 2. Danh sách file đã tạo hoặc chỉnh sửa

### Tạo mới
- `src/DentalManagement.Application/Reports/FinancialDashboard/GetFinancialDashboardHandler.cs`
- `tests/DentalManagement.Application.Tests/FinancialDashboardTests.cs`
- `frontend/src/features/reports/FinancialDashboardCharts.tsx`
- `docs/analysis/financial/phase-2-implementation-report.md` (khôi phục & cập nhật)

### Chỉnh sửa
- `src/DentalManagement.Application/Reports/FinancialDashboard/FinancialDashboardDto.cs`
- `src/DentalManagement.Application/Reports/FinancialDashboard/FinancialDashboardValidator.cs`
- `src/DentalManagement.Application/DependencyInjection/ServiceCollectionExtensions.cs`
- `src/DentalManagement.Api/Endpoints/ReportEndpoints.cs`
- `frontend/src/types/report.ts`
- `frontend/src/services/report-service.ts`
- `frontend/src/features/reports/FinancialReportView.tsx`

## 3. API & DTO thực tế

- **Endpoint**: `GET /api/v1/reports/financial-dashboard?preset={preset}&from={iso}&to={iso}`
- **Authorization**: `reports.view` (`DefaultPermissions.System.ViewReports`), yêu cầu clinic context (`RequireClinic()`).
- **Response (`FinancialDashboardDto`)**:
  - `clinicId`, `from`, `to`, `preset`
  - KPI: `invoicedRevenue`, `collectedRevenue`, `totalExpenses`, `netCashFlow`, `outstandingDebt`, `totalTransactionsCount`, `invoicesCount`, `paidInFullCount`, `partiallyPaidCount`, `unpaidCount`, `activeExpensesCount`
  - So sánh kỳ trước: `collectedRevenueChangePercent`, `totalExpensesChangePercent`, `netCashFlowChangePercent` (`null` nếu kỳ trước = 0 và kỳ hiện tại != 0)
  - Chi tiết & biểu đồ: `chartData` (`dateKey`, `revenue`, `expenses`, `netCashFlow`), `expenseBreakdown` (`category`, `amount`, `percentage`), `transactions`, `debtors`.

## 4. Công thức tính các chỉ số tài chính

1. **Invoiced Revenue**: $\sum \text{Invoice.TotalAmount}$ với `Status != Cancelled` và `IssuedAt` nằm trong `[from, to]`.
2. **Collected Revenue**: $\sum \text{Payment.Amount}$ trong `Invoice.Payments` với `PaidAt` nằm trong `[from, to]`. Không cộng trùng `Invoice.PaidAmount`.
3. **Total Expenses**: $\sum \text{Expense.Amount}$ với `Status == ExpenseStatus.Active` và `ExpenseDate` nằm trong `[from, to]`.
4. **Net Cash Flow**: $\text{CollectedRevenue} - \text{TotalExpenses}$.
5. **Outstanding Debt**: $\sum \text{Invoice.OutstandingAmount}$ của tất cả hóa đơn thuộc phòng khám có `Status != Cancelled` và `OutstandingAmount > 0` (snapshot hiện tại, không giới hạn theo khoảng thời gian lọc).
6. **So sánh kỳ trước**: Kỳ trước có độ dài bằng đúng `to - from`, kết thúc tại `from.AddTicks(-1)`. Tỷ lệ thay đổi = `Math.Round((current - previous) / Math.Abs(previous) * 100, 1)`.

## 5. Quy tắc xử lý Refund, Cancelled Invoice và Expense

- **Refund**: Lưu trong `Invoice.Payments` dưới dạng `Payment` có `Amount < 0` và `RefundedPaymentId != null`. Khi tính `CollectedRevenue` và `chartData.revenue`, cộng trực tiếp `p.Amount` nên tự động khấu trừ tiền hoàn đúng theo ngày phát sinh hoàn tiền (`PaidAt`).
- **Cancelled Invoice**: Loại trừ hoàn toàn khỏi `InvoicedRevenue`, `InvoicesCount`, và `OutstandingDebt`.
- **Cancelled Expense**: `MongoExpenseRepository.GetByClinicAsync` trả về cả chi phí Active và Cancelled; `GetFinancialDashboardHandler` lọc bắt buộc `e.Status == ExpenseStatus.Active` trước khi tính `TotalExpenses`, `ExpenseBreakdown`, `ActiveExpensesCount` và `chartData.expenses`.

## 6. Clinic Isolation & Timezone

- **Clinic Isolation**: `ClinicId` được lấy trực tiếp từ `ICurrentUser.ClinicId` ở backend (`ReportEndpoints.cs`), không nhận `clinicId` từ query/body client. Mọi truy vấn `IInvoiceRepository`, `IExpenseRepository`, `IPatientRepository` đều truyền `query.ClinicId`.
- **Timezone**: Sử dụng `AppointmentSchedule.ClinicOffset` (UTC+7 / `Asia/Ho_Chi_Minh`) và `IClock.UtcNow` để xác định ranh giới ngày của các preset (`today`, `last7days`, `thisMonth`, `lastMonth`, `thisYear`), sau đó quy đổi sang UTC để truy vấn DB và quy đổi ngược sang UTC+7 khi gom nhóm `ChartData` theo ngày (`yyyy-MM-dd` nếu $\le 62$ ngày) hoặc theo tháng (`yyyy-MM` nếu $> 62$ ngày).

## 7. Kết quả build và test thực tế

- **Backend (`dotnet test DentalManagement.sln --no-restore`)**:
  - `DentalManagement.Domain.Tests`: 151 passed, 0 failed.
  - `DentalManagement.Application.Tests`: 141 passed, 0 failed (bao gồm 8 tests mới trong `FinancialDashboardTests`).
  - `DentalManagement.Infrastructure.Tests`: 7 passed, 3 skipped (các test MongoDB integration có sẵn), 0 failed.
  - `DentalManagement.Api.Tests`: 28 passed, 0 failed.

## 8. Những vấn đề còn tồn tại & Phần chưa triển khai

- **Git / Remote**: Branch `quocBao` đang behind `origin/quocBao` 1 commit (`7aa98cfc`). Commit trên remote có xóa nhầm toàn bộ nội dung `EndpointRouteBuilderExtensions.cs` (-65 dòng), nên **không được pull/merge trực tiếp**. Cần xử lý đồng bộ remote an toàn (force-with-lease sau khi kiểm tra, hoặc cherry-pick/revert trên nhánh remote).
- **Frontend**: Cần kiểm tra thêm trên trình duyệt thực tế với dữ liệu MongoDB chạy live (E2E/UI verification).
- **Phạm vi ngoài Phase 2 (chưa triển khai theo đúng giới hạn)**:
  - Phase 3 – Doctor Revenue Statistics.
  - Phase 4 – Patient Debt Management (trang riêng).
  - Phase 5 – Receipt Management.
