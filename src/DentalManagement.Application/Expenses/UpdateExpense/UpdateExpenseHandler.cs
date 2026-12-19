using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;
using DentalManagement.Domain.Inventory;
using FluentValidation;

namespace DentalManagement.Application.Expenses.UpdateExpense;

public sealed class UpdateExpenseHandler : ICommandHandler<UpdateExpenseCommand, Result>
{
    private readonly IExpenseRepository _expenses;
    private readonly IStockDocumentRepository _stockDocuments;
    private readonly ITransactionRunner _transactions;
    private readonly IValidator<UpdateExpenseCommand> _validator;

    public UpdateExpenseHandler(
        IExpenseRepository expenses,
        IStockDocumentRepository stockDocuments,
        ITransactionRunner transactions,
        IValidator<UpdateExpenseCommand> validator)
    {
        _expenses = expenses;
        _stockDocuments = stockDocuments;
        _transactions = transactions;
        _validator = validator;
    }

    public async Task<Result> Handle(UpdateExpenseCommand command, CancellationToken cancellationToken)
    {
        var validation = await _validator.ValidateAsync(command, cancellationToken);
        if (!validation.IsValid)
        {
            return Result.Failure(
                "expense.invalid",
                string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));
        }

        return await _transactions.ExecuteAsync(async ct =>
        {
            var expense = await _expenses.GetByIdAsync(command.Id, ct);

            if (expense is null)
                return Result.Failure("expense.not_found", "Không tìm thấy phiếu chi.");

            if (expense.ClinicId != command.ClinicId)
                return Result.Failure("expense.forbidden", "Không có quyền truy cập phiếu chi này.");

            var previousPaymentStatus = expense.PaymentStatus;
            var result = expense.UpdateDetails(
                command.Category,
                command.Amount,
                command.ExpenseDate,
                command.Description,
                command.Reference,
                command.Payee,
                command.PaymentMethod,
                command.PaymentStatus);

            if (result.IsFailure)
                return result;

            await _expenses.ReplaceAsync(expense, ct);

            // Keep linked stock receipt Paid flag synchronized when payment status changes
            if (expense.SourceType == ExpenseSourceType.StockReceipt &&
                expense.SourceId.HasValue &&
                expense.PaymentStatus != previousPaymentStatus)
            {
                var doc = await _stockDocuments.GetAsync(expense.SourceId.Value, ct);
                if (doc is not null && doc.ClinicId == command.ClinicId && doc.Kind == StockDocumentKind.Receipt && doc.Status == StockDocumentStatus.Posted)
                {
                    await _stockDocuments.UpdateAsync(doc with { Paid = expense.PaymentStatus == ExpensePaymentStatus.Paid }, ct);
                }
            }

            return Result.Success();
        }, cancellationToken);
    }
}
