using DentalManagement.Api.Contracts;
using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Notifications.Common;
using DentalManagement.Application.Notifications.GetNotifications;
using DentalManagement.Application.Notifications.MarkAllAsRead;
using DentalManagement.Application.Notifications.MarkAsRead;
using DentalManagement.Domain.Common;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class NotificationEndpoints
{
    public static IEndpointRouteBuilder MapNotificationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/notifications")
            .WithTags("Notifications")
            .RequireAuthorization();
        group.RequireClinic();

        // 1. Lấy danh sách thông báo mới nhất và số lượng chưa đọc
        group.MapGet("/", async (
            [FromQuery] int? limit,
            [FromServices] ICurrentUser currentUser,
            [FromServices] IQueryHandler<GetNotificationsQuery, Result<NotificationListDto>> handler,
            CancellationToken cancellationToken) =>
        {
            var query = new GetNotificationsQuery(
                currentUser.ClinicId!.Value,
                currentUser.UserId,
                limit ?? 20);

            var result = await handler.Handle(query, cancellationToken);
            return Results.Ok(new ApiResponse<NotificationListDto>(result.Value!));
        })
        .WithName("GetNotifications");

        // 2. Đánh dấu một thông báo đã đọc
        group.MapPatch("/{notificationId:guid}/read", async (
            Guid notificationId,
            [FromServices] ICurrentUser currentUser,
            [FromServices] ICommandHandler<MarkNotificationAsReadCommand, Result<bool>> handler,
            CancellationToken cancellationToken) =>
        {
            var command = new MarkNotificationAsReadCommand(
                currentUser.ClinicId!.Value,
                notificationId);

            var result = await handler.Handle(command, cancellationToken);
            if (result.IsFailure)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Không tìm thấy thông báo",
                    detail: result.Error!.Message);
            }

            return Results.Ok(new ApiResponse<bool>(true));
        })
        .WithName("MarkNotificationAsRead");

        // 3. Đánh dấu tất cả thông báo đã đọc
        group.MapPatch("/read-all", async (
            [FromServices] ICurrentUser currentUser,
            [FromServices] ICommandHandler<MarkAllNotificationsAsReadCommand, Result<bool>> handler,
            CancellationToken cancellationToken) =>
        {
            var command = new MarkAllNotificationsAsReadCommand(
                currentUser.ClinicId!.Value,
                currentUser.UserId);

            await handler.Handle(command, cancellationToken);
            return Results.Ok(new ApiResponse<bool>(true));
        })
        .WithName("MarkAllNotificationsAsRead");

        return endpoints;
    }
}
