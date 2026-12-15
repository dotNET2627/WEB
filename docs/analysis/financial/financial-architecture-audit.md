# Financial Architecture Audit

## 1. Repository Structure
The project follows a Clean Architecture pattern with the following layers:
- `DentalManagement.Domain`: Contains core business entities (`Invoice`, `Payment`, `TreatmentPlan`, `TreatmentStep`, `Doctor`, `Patient`).
- `DentalManagement.Application`: Implements CQRS pattern for business logic. Found relevant services in `Billing`, `Invoices`, and `Treatments` folders.
- `DentalManagement.Infrastructure`: Handles data persistence (EF Core likely used).
- `DentalManagement.Api`: Exposes RESTful endpoints.

## 2. Key Entities
- **Invoice (`DentalManagement.Domain\Billing\Invoice.cs`)**:
    - Fields: `InvoiceNumber`, `PatientId`, `ClinicId`, `Status`, `DiscountAmount`, `DiscountPercent`, `TotalAmount`, `PaidAmount`, `OutstandingAmount`, `IssuedAt`.
    - Handles status transitions (Unpaid, PartiallyPaid, Paid, Cancelled).
- **Payment (`DentalManagement.Domain\Billing\Invoice.cs`)**:
    - Fields: `Amount`, `Method`, `PaidAt`, `Reference`, `Note`.
    - Linked to `Invoice`.
- **TreatmentPlan (`DentalManagement.Domain\Treatments\TreatmentPlan.cs`)**:
    - Fields: `PatientId`, `ClinicId`, `Name`, `EstimatedCost`, `DoctorId`, `Status`.
- **TreatmentStep (`DentalManagement.Domain\Treatments\TreatmentStep.cs`)**:
    - Fields: `TreatmentPlanId`, `StepName`, `DoctorId`, `Cost`, `Status`, `CompletedAt`.
- **Doctor (`DentalManagement.Domain\Doctors\Doctor.cs`)**:
    - Represents the practitioner.

## 3. Existing Financial Logic
- **`GetFinancialReportHandler` (`DentalManagement.Application\Invoices\Reports\GetFinancialReport\GetFinancialReportHandler.cs`)**:
    - Already calculates: Total Collected, Revenue by Payment Method, Total Invoiced, Outstanding Debt, List of Debtors.
    - Uses `IInvoiceRepository` and `IPatientRepository`.
- **Invoices**: Creation, Cancellation, and Payment Recording are implemented.

## 4. Gaps Identified
- **Expense Management**: No `Expense` or `Payout` entities found. Need to implement from scratch.
- **Doctor Revenue breakdown**: While `TreatmentStep` has `DoctorId` and `Cost`, and `Invoice` links to `Patient`, there is no explicit service to aggregate revenue *by doctor* across invoices or treatment steps in a consolidated statistics view.
- **Net Profit**: Calculation of Profit (Revenue - Expenses) is missing because Expenses are missing.
- **Frontend**: Need to verify if the financial dashboard UI exists and matches the mockup.
