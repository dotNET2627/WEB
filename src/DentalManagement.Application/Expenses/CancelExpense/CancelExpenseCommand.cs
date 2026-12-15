namespace DentalManagement.Application.Expenses.CancelExpense;

public sealed record CancelExpenseCommand(Guid Id, Guid ClinicId);