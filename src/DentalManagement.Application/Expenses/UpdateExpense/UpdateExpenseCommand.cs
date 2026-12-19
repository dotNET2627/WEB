using DentalManagement.Domain.Financial;

namespace DentalManagement.Application.Expenses.UpdateExpense;

public sealed record UpdateExpenseCommand(
    Guid Id,
    Guid ClinicId,
    ExpenseCategory Category,
    decimal Amount,
    DateTimeOffset ExpenseDate,
    string? Description,
    string? Reference,
    string? Payee = null,
    string? PaymentMethod = null,
    ExpensePaymentStatus? PaymentStatus = null);
