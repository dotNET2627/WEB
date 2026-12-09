using DentalManagement.Api.Contracts;
using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Recalls.Common;
using DentalManagement.Application.Recalls.GenerateFollowUpRecall;
using DentalManagement.Application.Recalls.GetFollowUpRecalls;
using DentalManagement.Application.Recalls.UpdateFollowUpRecallStatus;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Recalls;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class RecallEndpoints
{
    public static IEndpointRouteBuilder MapRecallEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/recalls")
            .WithTags("Recalls")
            .RequireAuthorization();
        group.RequireClinic();

        // 1. Lấy danh sách bệnh nhân cần gọi điện nhắc lịch tái khám
        group.MapGet("/", async (
            [FromQuery] FollowUpRecallStatus? status,
            [FromQuery] DateTimeOffset? fromDate,
            [FromQuery] DateTimeOffset? toDate,
            [FromServices] ICurrentUser currentUser,
            [FromServices] IQueryHandler<GetFollowUpRecallsQuery, Result<IReadOnlyList<FollowUpRecallDto>>> handler,
            CancellationToken cancellationToken,
            [FromQuery] bool overdueOnly = false) =>
        {
            var query = new GetFollowUpRecallsQuery(
                currentUser.ClinicId!.Value,
                status,
                fromDate,
                toDate,
                overdueOnly);

            var result = await handler.Handle(query, cancellationToken);
            return Results.Ok(new ApiResponse<IReadOnlyList<FollowUpRecallDto>>(result.Value!));
        })
        .WithName("GetFollowUpRecalls")
        .RequireAuthorization(DefaultPermissions.Patients.Read);

        // 2. Sinh lịch hẹn tái khám định kỳ dựa trên ngày hoàn thành thủ thuật
        group.MapPost("/generate", async (
            [FromBody] GenerateFollowUpRecallRequest request,
            [FromServices] ICurrentUser currentUser,
            [FromServices] ICommandHandler<GenerateFollowUpRecallCommand, Result<Guid>> handler,
            [FromServices] IValidator<GenerateFollowUpRecallCommand> validator,
            CancellationToken cancellationToken) =>
        {
            var command = new GenerateFollowUpRecallCommand(
                currentUser.ClinicId!.Value,
                request.TreatmentStepId,
                request.IntervalDays);

            var validationResult = await validator.ValidateAsync(command, cancellationToken);
            if (!validationResult.IsValid)
            {
                return Results.ValidationProblem(validationResult.ToDictionary());
            }

            var result = await handler.Handle(command, cancellationToken);
            if (result.IsFailure)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status400BadRequest,
                    title: "Không thể sinh lịch tái khám",
                    detail: result.Error!.Message);
            }

            return Results.Ok(new ApiResponse<Guid>(result.Value));
        })
        .WithName("GenerateFollowUpRecall")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        // 3. Cập nhật trạng thái cuộc gọi nhắc lịch của lễ tân
        group.MapPatch("/{recallId:guid}/status", async (
            Guid recallId,
            [FromBody] UpdateFollowUpRecallStatusRequest request,
            [FromServices] ICurrentUser currentUser,
            [FromServices] ICommandHandler<UpdateFollowUpRecallStatusCommand, Result<bool>> handler,
            CancellationToken cancellationToken) =>
        {
            var command = new UpdateFollowUpRecallStatusCommand(
                currentUser.ClinicId!.Value,
                recallId,
                request.Status,
                request.CallNotes,
                request.BookedAppointmentId);

            var result = await handler.Handle(command, cancellationToken);
            if (result.IsFailure)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Không tìm thấy lịch nhắc tái khám",
                    detail: result.Error!.Message);
            }

            return Results.Ok(new ApiResponse<bool>(true));
        })
        .WithName("UpdateFollowUpRecallStatus")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        return endpoints;
    }
}
