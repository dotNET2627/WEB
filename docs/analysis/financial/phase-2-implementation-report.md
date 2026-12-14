# Phase 2 – Financial Dashboard Implementation Report

## 1. Analysis Summary (Bước 1 – Analyze)

### 1.1 Current Data Sources Mapping

| Dashboard Metric | Current Source | Collection | Key Fields | Notes |
|-----------------|----------------|------------|------------|-------|
| **Total Invoiced Revenue** | `Invoice` | `invoices` | `TotalAmount`, `IssuedAt`, `Status` | Only non-cancelled invoices issued in period |
| **Collected Revenue** | `Invoice.Payments` | `invoices` (embedded) | `Amount`, `Method`, `PaidAt`, `RefundedPaymentId` | Payments in period; refunds have negative Amount |
| **Cash/Transfer/Card/Insurance Breakdown** | Same as above | Same | `Method` field filtering | Method strings: "Cash", "Transfer", "Card", "Insurance" |
| **Total Expenses** | `Expense` | `expenses` (new Phase 1) | `Amount`, `ExpenseDate`, `Status` | Only `Status = Active` |
| **Expense by Category** | `Expense` | `expenses` | `Category` enum, `Amount` | Enum: Supplies, Utilities, Rent, Salaries, etc. |
| **Outstanding Debt** | `Invoice` | `invoices` | `OutstandingAmount`, `Status` | Sum of OutstandingAmount for non-cancelled invoices |
| **Previous Period Comparison** | Computed | Computed | Same sources | Need to compute for same duration |

### 1.2 Existing Endpoints & Frontend

- **Backend**: `GET /api/v1/reports/financial` → `GetFinancialReportHandler`
- **Frontend**: `FinancialReportView.tsx` uses `reportService.getFinancialReport()`
- **Existing DTO**: `FinancialReportDto` has most KPIs but **missing**:
  - Total Expenses
  - Net Cash Flow
  - Expense by Category
  - Time-series data for charts (daily/monthly)
  - Previous period comparison

### 1.3 Key Business Rules Identified

1. **Invoice Status**: Cancelled invoices excluded from revenue calculations
2. **Payments**: Refunds stored as negative Amount with `RefundedPaymentId` set
3. **Expenses**: Only `ExpenseStatus.Active` included; `Cancelled` excluded
4. **Clinic Isolation**: All queries filtered by `ClinicId` from `ICurrentUser`
5. **Timezone**: Uses UTC for storage; frontend sends local dates converted to UTC boundaries
6. **Outstanding Debt**: Current snapshot (all time), not period-specific

### 1.4 Gaps Requiring Implementation

| Gap | Solution |
|-----|----------|
| No Expense aggregation in financial report | Extend handler or create new dashboard handler |
| No time-series data for charts | Add aggregation queries (daily/monthly buckets) |
| No previous period comparison | Compute in handler |
| Frontend expects chart data | New DTO fields + chart components |
