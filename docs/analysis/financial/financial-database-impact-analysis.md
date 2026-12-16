# Financial Database Impact Analysis

## 1. Database Engine
The project uses **MongoDB** as its primary database, as evidenced by `MongoDatabaseContext.cs`.

## 2. Impact of Financial Module

### 2.1 New Collection: `Expenses`
- **Purpose**: To store operational costs and payouts.
- **Fields (Proposed `ExpenseDocument`)**:
    - `Id` (Guid)
    - `ClinicId` (Guid) - Multi-tenancy support.
    - `Category` (string) - e.g., "Utilities", "Salaries", "Supplies".
    - `Amount` (decimal)
    - `Description` (string)
    - `ExpenseDate` (DateTimeOffset)
    - `CreatedBy` / `CreatedAt` / `UpdatedAt` (Audit fields).

### 2.2 Existing Collections (No Changes Required)
- **`Invoices`**: Already stores invoice data, statuses, and payment records.
- **`TreatmentPlans` / `TreatmentSteps`**: Already store cost data and doctor assignments.
- **`Patients` / `Doctors`**: No changes needed to patient or doctor entities.

### 2.3 Data Integrity & Reconciliation
- Since it's MongoDB, there are no foreign key constraints at the database level.
- Reconciliation logic must be implemented in the Application layer (already partially present in `GetFinancialReportHandler`).
- **Outstanding Debt**: Calculated dynamically or stored as a computed field in the application logic. The existing `Invoice` entity calculates this as `TotalAmount - PaidAmount`.

## 3. Migration Strategy
- No schema migrations required for MongoDB.
- New collections are created automatically upon first use by the `MongoDatabaseContext`.
- No impact on existing data.
