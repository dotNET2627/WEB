using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Services;
using Microsoft.AspNetCore.Mvc;
using DentalManagement.Application.Common;
using DentalManagement.Application.Expenses;
using DentalManagement.Application.Expenses.CreateExpense;
using DentalManagement.Application.Expenses.ListExpenses;
using DentalManagement.Application.Expenses.UpdateExpense;
using DentalManagement.Application.Expenses.CancelExpense;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;

namespace DentalManagement.Api.Endpoints;

public static class ExpenseEndpoints
{
    public static IEndpointRouteBuilder MapExpenseEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/expenses").WithTags("Expenses");
        group.RequireClinic();

        // POST / — tạo chi phí
        group.MapPost("/", async (
            CreateExpenseRequest req,
            [FromServices] ICurrentUser user,
            ICommandHandler<CreateExpenseCommand, Result<Guid>> handler,
            CancellationToken ct) =>
        {
            var command = new CreateExpenseCommand(
                user.ClinicId!.Value,
                req.Category,
                req.Amount,
                req.ExpenseDate,
                req.Description,
                req.Reference,
                user.UserId);

            var result = await handler.Handle(command, ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/expenses/{result.Value}", new { id = result.Value })
                : MapError(result.Error!);
        })
        .WithName("CreateExpense")
        .RequireAuthorization(DefaultPermissions.Expenses.Create);

        // GET / — danh sách chi phí
        group.MapGet("/", async (
            DateTimeOffset? from,
            DateTimeOffset? to,
            ExpenseCategory? category,
            [FromServices] ICurrentUser user,
            IQueryHandler<ListExpensesQuery, Result<IReadOnlyList<ExpenseSummaryDto>>> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(
                new ListExpensesQuery(user.ClinicId!.Value, from, to, category), ct);

            return result.IsSuccess
                ? Results.Ok(result.Value)
                : Results.Problem(statusCode: 500, detail: result.Error!.Message);
        })
        .WithName("ListExpenses")
        .RequireAuthorization(DefaultPermissions.Expenses.Read);

        // PUT /{id} — cập nhật chi phí
        group.MapPut("/{id:guid}", async (
            Guid id,
            UpdateExpenseRequest req,
            [FromServices] ICurrentUser user,
            ICommandHandler<UpdateExpenseCommand, Result> handler,
            CancellationToken ct) =>
        {
            var command = new UpdateExpenseCommand(
                id,
                user.ClinicId!.Value,
                req.Category,
                req.Amount,
                req.ExpenseDate,
                req.Description,
                req.Reference);

            var result = await handler.Handle(command, ct);
            return result.IsSuccess
                ? Results.NoContent()
                : MapError(result.Error!);
        })
        .WithName("UpdateExpense")
        .RequireAuthorization(DefaultPermissions.Expenses.Update);

        // DELETE /{id} — hủy chi phí
        group.MapDelete("/{id:guid}", async (
            Guid id,
            [FromServices] ICurrentUser user,
            ICommandHandler<CancelExpenseCommand, Result> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(new CancelExpenseCommand(id, user.ClinicId!.Value), ct);
            return result.IsSuccess
                ? Results.NoContent()
                : MapError(result.Error!);
        })
        .WithName("CancelExpense")
        .RequireAuthorization(DefaultPermissions.Expenses.Delete);

        return endpoints;
    }

    private static IResult MapError(Error error) => error.Code switch
    {
        "expense.not_found"       => Results.Problem(statusCode: 404, title: "Không tìm thấy", detail: error.Message),
        "expense.forbidden"       => Results.Problem(statusCode: 403, title: "Không có quyền", detail: error.Message),
        "expense.cancelled"       => Results.Problem(statusCode: 422, title: "Chi phí đã hủy", detail: error.Message),
        "expense.already_cancelled" => Results.Problem(statusCode: 422, title: "Chi phí đã bị hủy", detail: error.Message),
        "expense.invalid_amount"  => Results.Problem(statusCode: 422, title: "Số tiền không hợp lệ", detail: error.Message),
        _                         => Results.Problem(statusCode: 400, detail: error.Message)
    };

    // ── Request records ────────────────────────────────────────────────────────
    public sealed record CreateExpenseRequest(
        ExpenseCategory Category,
        decimal Amount,
        DateTimeOffset ExpenseDate,
        string? Description,
        string? Reference);

    public sealed record UpdateExpenseRequest(
        ExpenseCategory Category,
        decimal Amount,
        DateTimeOffset ExpenseDate,
        string? Description,
        string? Reference);
}