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

## 5. Quy tắc xử lý Refund, Cancelled Invoice và Expense (Financial Ledger Semantics)

Hệ thống tách bạch rõ ràng giữa **chỉ số theo hóa đơn (Invoice-based)** và **chỉ số dòng tiền thực tế (Cash-flow-based)**:

- **Cancelled Invoice**: `Invoice.Cancel()` chỉ đổi `Status = InvoiceStatus.Cancelled` mà không xóa `Payments`, và `Invoice.RecordRefund()` vẫn cho phép hoàn tiền trên hóa đơn đã hủy. Do đó:
  - **Invoiced Revenue & InvoicesCount**: Loại trừ hoàn toàn hóa đơn `Cancelled`.
  - **Outstanding Debt**: Loại trừ hoàn toàn hóa đơn `Cancelled` (chỉ tính `Status != Cancelled && OutstandingAmount > 0`).
- **Actual Payment & Collected Revenue**: Tổng hợp theo `Payment.Amount` thực tế có `PaidAt` trong kỳ (`[from, to]`), **bao gồm** các giao dịch thanh toán lịch sử thuộc hóa đơn sau đó bị `Cancelled`. Không cộng trùng `Invoice.PaidAmount`.
- **Actual Refund**: Lưu trong `Invoice.Payments` dưới dạng `Payment` có `Amount < 0` và `RefundedPaymentId != null`. Khi tính `CollectedRevenue`, `Transactions` và `chartData.revenue`, cộng trực tiếp `p.Amount` theo ngày `PaidAt` thực tế của giao dịch hoàn tiền (kể cả khi Refund phát sinh khác kỳ với Payment gốc hoặc trên hóa đơn `Cancelled`).
- **Cancelled Expense**: `MongoExpenseRepository.GetByClinicAsync` trả về cả chi phí Active và Cancelled; `GetFinancialDashboardHandler` lọc bắt buộc `e.Status == ExpenseStatus.Active` trước khi tính `TotalExpenses`, `ExpenseBreakdown`, `ActiveExpensesCount` và `chartData.expenses`.

## 6. Clinic Isolation & Timezone

- **Clinic Isolation**: `ClinicId` được lấy trực tiếp từ `ICurrentUser.ClinicId` ở backend (`ReportEndpoints.cs`), không nhận `clinicId` từ query/body client. Mọi truy vấn `IInvoiceRepository`, `IExpenseRepository`, `IPatientRepository` đều truyền `query.ClinicId`.
- **Timezone**: Sử dụng `AppointmentSchedule.ClinicOffset` (UTC+7 / `Asia/Ho_Chi_Minh`) và `IClock.UtcNow` để xác định ranh giới ngày của các preset (`today`, `last7days`, `thisMonth`, `lastMonth`, `thisYear`), sau đó quy đổi sang UTC để truy vấn DB và quy đổi ngược sang UTC+7 khi gom nhóm `ChartData` theo ngày (`yyyy-MM-dd` nếu $\le 62$ ngày) hoặc theo tháng (`yyyy-MM` nếu $> 62$ ngày).

## 7. Các lỗi phát hiện & đã sửa

1. **Tách bạch Invoice-based vs Cash-flow-based cho Cancelled Invoice**:
   - *Vấn đề*: Trước đó `GetFinancialDashboardHandler` bỏ qua toàn bộ `Payments` của hóa đơn `Cancelled`, làm mất lịch sử dòng tiền thực tế khi một hóa đơn đã thu một phần bị hủy hoặc hoàn tiền sau khi hủy.
   - *Cách sửa*: Giữ loại trừ `Cancelled` ở `InvoicedRevenue`, `InvoicesCount` và `OutstandingDebt`, nhưng vẫn tổng hợp các `Payment` / `Refund` thực tế trong `CollectedRevenue`, `Transactions` và `ChartData` theo `PaidAt`.
2. **Race condition trên Frontend khi đổi bộ lọc thời gian nhanh**:
   - *Nguyên nhân*: `FinancialReportView.tsx` gọi song song `getFinancialReport` và `getFinancialDashboard` nhưng không dùng `AbortController`, có thể bị request chậm hơn ghi đè dữ liệu của request mới nhất.
   - *Cách sửa*: Bổ sung tham số `signal?: AbortSignal` vào `reportService.getFinancialReport(...)` và dùng `AbortController` chung cho cả hai request trong `useEffect` của `FinancialReportView.tsx`.
3. **Dọn dẹp `.gitignore` và báo cáo trùng lặp**:
   - *Cách sửa*: Gỡ `docs/analysis` khỏi `.gitignore` và xóa file trùng lặp `docs/phase-2-implementation-report.md`, thống nhất một báo cáo chính thức tại `docs/analysis/financial/phase-2-implementation-report.md`.

## 8. Kết quả build và test thực tế

- **Backend Unit & API Tests (`dotnet test DentalManagement.sln --no-restore`)**:
  - `DentalManagement.Domain.Tests`: 151 passed, 0 failed.
  - `DentalManagement.Application.Tests`: 151 passed, 0 failed (bao gồm 18 test cases trong `FinancialDashboardTests`).
  - `DentalManagement.Infrastructure.Tests` (không có replica set): 7 passed, 3 skipped (`PatientFinanceTests`, `TreatmentProgressTests`, `MedicineCatalogTests` yêu cầu replica set / `FINANCE_TEST_MONGO`), 0 failed (và `FinancialDashboardRepositoryTests` skip khi chưa đặt `FINANCE_TEST_MONGO`).
  - `DentalManagement.Api.Tests`: 28 passed, 0 failed.
- **MongoDB Integration Tests (`FINANCE_TEST_MONGO="mongodb://localhost:27017/?retryWrites=false" dotnet test ... --filter FinancialDashboardRepositoryTests`)**:
  - `FinancialDashboardRepositoryTests.GetForFinancialReportAsync_And_DashboardHandler_VerifyLedgerAndClinicIsolation`: **1 passed, 0 failed** trên MongoDB thật (`localhost:27017`, standalone với `retryWrites=false`). Xác minh `GetForFinancialReportAsync` lấy đủ thanh toán kỳ hiện tại, thanh toán kỳ trước, hóa đơn `Cancelled` có payment + refund sau hủy, công nợ cũ, cô lập `ClinicId`, và đối chiếu khớp 100% số liệu tính tay (`InvoicedRevenue = 1,000,000`, `CollectedRevenue = 500,000`, `TotalExpenses = 150,000`, `NetCashFlow = 350,000`, `OutstandingDebt = 900,000`, `+66.7%` / `+50.0%` / `+75.0%`).
  - *Giới hạn môi trường MongoDB*: Instance MongoDB local tại `localhost:27017` chạy ở chế độ standalone (không phải replica set), nên `PatientFinanceTests` (sử dụng `session.StartTransaction()`) thất bại với lỗi `Transaction numbers are only allowed on a replica set member or mongos`.
- **Frontend Dependencies & Build**:
  - Đã xác định nguyên nhân lệch lockfile: `frontend/package.json` sử dụng `next@^16.4.6` & `eslint-config-next@^16.4.6` (phù hợp với `eslint.config.mjs` có rule `react-hooks/set-state-in-effect`), trong khi `frontend/package-lock.json` cũ đang giữ `next@^16.3.5` & `eslint-config-next@^15.2.0`. Đã đồng bộ `package-lock.json` bằng `npm install --package-lock-only` và chạy:
  - `npm ci`: **PASS** (cài đặt 538 packages, exit code 0).
  - `npm run typecheck` (`tsc --noEmit`): **PASS** (0 lỗi).
  - `npm run build` (`next build`): **PASS** (compile thành công Next.js 16.4.6 Turbopack, static generation 61/61 routes bao gồm `/reports/financial`).
  - `npm run lint` (`eslint .`): **FAIL** với lỗi `TypeError: Converting circular structure to JSON ... @eslint/eslintrc` do `frontend/eslint.config.mjs` vẫn dùng `FlatCompat.extends("next/core-web-vitals", "next/typescript")` thay vì cấu hình flat config trực tiếp của `eslint-config-next@16.4.6`.

## 9. Những vấn đề còn tồn tại & Phần chưa triển khai

- **Browser E2E Runtime**: Chưa chạy phiên trình duyệt live (Playwright) tương tác trực tiếp với API + MongoDB; mới xác minh code-level (`AbortController`, loading/error/empty states, TypeScript & Next.js production build).
- **ESLint config**: `frontend/eslint.config.mjs` cần được nâng cấp bỏ `FlatCompat` để tương thích với `eslint-config-next@16.4.6` (ngoài phạm vi Phase 2).
- **Phạm vi ngoài Phase 2 (chưa triển khai theo đúng giới hạn)**:
  - Phase 3 – Doctor Revenue Statistics.
  - Phase 4 – Patient Debt Management (trang riêng).
  - Phase 5 – Receipt Management.
