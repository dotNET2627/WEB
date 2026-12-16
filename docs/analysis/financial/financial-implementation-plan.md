# Financial Implementation Plan

## 1. Backend Implementation

### Domain
- Create `Expense` entity in `DentalManagement.Domain\Financial`.
- Define `ExpenseCategory` enum if necessary.

### Application
- Create `Expenses` feature folder in `DentalManagement.Application`.
- Implement CQRS handlers for `CreateExpense`, `ListExpenses`, `UpdateExpense`, `DeleteExpense`.
- Update `GetFinancialReportHandler` to fetch and include `Expenses` in `FinancialReportDto`.
- Implement `GetDoctorRevenueHandler` for doctor revenue statistics.

### Infrastructure
- Register new `Expenses` collection in `MongoDatabaseContext`.

### API
- Implement `ExpenseEndpoints.cs` to map new endpoints.
- Update `ReportEndpoints.cs` to add the `GetDoctorRevenue` endpoint.

## 2. Frontend Implementation
- Build "Financial Dashboard" using existing chart libraries.
- Build "Receipt Management" page (reusing existing Invoice views).
- Build "Expense Management" page (list, create, update, delete).
- Build "Doctor Revenue Statistics" page.
- Build "Patient Debt Management" page.

## 3. Testing
- Unit tests for `Expense` entity and new handlers.
- Integration tests for new endpoints.
- Ensure existing financial reporting tests remain passing.
