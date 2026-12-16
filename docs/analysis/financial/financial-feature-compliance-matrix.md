# Financial Feature Compliance Matrix

| Feature | Requirement | Existing Implementation | Gap | Proposed Change |
|---|---|---|---|---|
| **1. Financial Dashboard** | Stats for Revenue, Expenses, Profit, Charts | Partial. `GetFinancialReportHandler` calculates revenue metrics. | Missing Expense metrics and Net Profit calculation. UI needs verification. | Add `Expense` entity. Update `FinancialReportDto` and handler to include expenses and profit. Implement dashboard UI. |
| **2. Receipt Management** | View/Add/Edit/Delete Receipts based on Financial Plans | High. `Invoice` and `Payment` entities exist. `CreateInvoice`, `RecordPayment` handlers exist. | "Edit/Delete" of invoices/payments might need refinements to match "Receipt" terminology and business rules. | Ensure UI displays `Invoice` data as "Phiếu thu". Add Edit/Delete logic if missing or restricted. |
| **3. Expense Management** | View/Add/Edit/Delete Expenses | Not Implemented. | Entire module missing. | Create `Expense` entity, repository, and application services (Create, List, Update, Delete). Implement UI. |
| **4. Doctor Revenue Statistics** | Revenue by doctor from treatment plans/patients | Low. `TreatmentStep` has `DoctorId` and `Cost`, but no summary report. | Missing dedicated doctor revenue reporting logic and UI. | Create a new query handler to aggregate revenue by `DoctorId` from completed `TreatmentStep` or linked `Invoice` records. |
| **5. Patient Debt Management** | List patients with outstanding balances | High. `GetFinancialReportHandler` already lists debtors with `TotalDebt`. | UI needs to be accessible as a dedicated "Công nợ" page. | Leverage existing `GetFinancialReport` logic. Implement dedicated UI for debt management. |
