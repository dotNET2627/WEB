# Financial API Impact Analysis

## 1. Existing Endpoints
- `GET /api/v1/reports/financial`: Already provides comprehensive financial reporting.
- `POST /api/v1/invoices`: Creates invoices.
- `POST /api/v1/invoices/{id}/payments`: Records payments.
- `PATCH /api/v1/invoices/{id}/cancel`: Cancels invoices.

## 2. Proposed New Endpoints

### 2.1 Expense Management
- `POST /api/v1/expenses`: Create new expense record.
- `GET /api/v1/expenses`: List expenses with filters (date range, category).
- `PUT /api/v1/expenses/{id}`: Update expense.
- `DELETE /api/v1/expenses/{id}`: Delete expense.

### 2.2 Doctor Revenue Statistics
- `GET /api/v1/reports/doctor-revenue`:
    - Query parameters: `doctorId`, `from`, `to`.
    - Returns: Consolidated revenue per doctor.

## 3. Impact on Existing API
- **No breaking changes** required for existing endpoints.
- The `GetFinancialReport` endpoint needs to be extended to include `Expense` data in its response DTO.
- The `Invoice` API is sufficient for Receipt Management; just need to ensure the Frontend treats it correctly as a "Receipt" module.
