using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Expenses.CreateExpense;

public sealed record CreateExpenseCommand(
    Guid ClinicId,
    ExpenseCategory Category,
    decimal Amount,
    DateTimeOffset ExpenseDate,
    string? Description,
    string? Reference,
    Guid? CreatedBy,
    string? Payee = null,
    string? PaymentMethod = null,
    ExpensePaymentStatus PaymentStatus = ExpensePaymentStatus.Paid);
