using DentalManagement.Api.Contracts;
using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Security;
using DentalManagement.Application.Treatments.ApplyPromotion;
using DentalManagement.Application.Treatments.Common;
using DentalManagement.Application.Treatments.CreateTreatmentPlan;
using DentalManagement.Application.Treatments.DeleteTreatmentPlan;
using DentalManagement.Application.Treatments.ExportTreatmentPlanPdf;
using DentalManagement.Application.Treatments.GetTreatmentPlanFinancialSummary;
using DentalManagement.Application.Treatments.GetTreatmentPlansByPatient;
using DentalManagement.Application.Treatments.RemovePromotion;
using DentalManagement.Application.Treatments.UpdateTreatmentPlan;
using DentalManagement.Application.Treatments.SignTreatmentPlan;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Treatments;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class TreatmentPlanEndpoints
{
    public static IEndpointRouteBuilder MapTreatmentPlanEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/patients/{patientId:guid}/treatment-plans")
            .WithTags("TreatmentPlans")
            .RequireAuthorization();
        group.RequireClinic();

        // 1. Tạo mới phác đồ điều trị cho bệnh nhân
        group.MapPost("/", async (
            Guid patientId,
            [FromBody] CreateTreatmentPlanRequest request,
            [FromServices] ICurrentUser currentUser,
            [FromServices] ICommandHandler<CreateTreatmentPlanCommand, Result<Guid>> handler,
            [FromServices] IValidator<CreateTreatmentPlanCommand> validator,
            CancellationToken cancellationToken) =>
        {
            var command = ToDetails(patientId, currentUser.ClinicId!.Value, request);

            var validationResult = await validator.ValidateAsync(command, cancellationToken);
            if (!validationResult.IsValid)
            {
                return Results.ValidationProblem(validationResult.ToDictionary());
            }

            var result = await handler.Handle(command, cancellationToken);
            if (result.IsFailure)
            {
                var error = result.Error!;
                return error.Code switch
                {
                    "patient.not_found" or "doctor.not_found" => Results.Problem(
                        statusCode: StatusCodes.Status404NotFound,
                        title: "Không tìm thấy",
                        detail: error.Message),
                    _ => Results.Problem(
                        statusCode: StatusCodes.Status400BadRequest,
                        title: "Lỗi tạo phác đồ điều trị",
                        detail: error.Message)
                };
            }

            return Results.Created($"/api/v1/patients/{patientId}/treatment-plans/{result.Value}", new ApiResponse<Guid>(result.Value));
        })
        .WithName("CreateTreatmentPlan")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        // 2. Lấy danh sách phác đồ điều trị của bệnh nhân
        group.MapGet("/", async (
            Guid patientId,
            [FromServices] ICurrentUser currentUser,
            [FromServices] IQueryHandler<GetTreatmentPlansByPatientQuery, Result<IReadOnlyList<TreatmentPlanDto>>> handler,
            CancellationToken cancellationToken) =>
        {
            var query = new GetTreatmentPlansByPatientQuery(currentUser.ClinicId!.Value, patientId);
            var result = await handler.Handle(query, cancellationToken);

            return result.IsSuccess
                ? Results.Ok(result.Value)
                : Results.Problem(
                    statusCode: StatusCodes.Status400BadRequest,
                    title: "Lỗi lấy danh sách phác đồ",
                    detail: result.Error!.Message);
        })
        .WithName("GetTreatmentPlansByPatient")
        .RequireAuthorization(DefaultPermissions.Patients.Read);

        group.MapDelete("/{planId:guid}", async (
            Guid patientId, Guid planId, ICurrentUser user,
            ICommandHandler<DeleteTreatmentPlanCommand, Result> handler, CancellationToken ct) =>
        {
            if (user.UserId is not { } actor) return Results.Unauthorized();
            var result = await handler.Handle(new(user.ClinicId!.Value, patientId, planId, actor), ct);
            return result.IsSuccess
                ? Results.NoContent()
                : Results.Problem(statusCode: StatusCodes.Status404NotFound, detail: result.Error!.Message);
        })
        .WithName("DeleteTreatmentPlan")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        group.MapPut("/{planId:guid}", async (
            Guid patientId,
            Guid planId,
            CreateTreatmentPlanRequest request,
            ICurrentUser user,
            ICommandHandler<UpdateTreatmentPlanCommand, Result<TreatmentPlanDto>> handler,
            IValidator<CreateTreatmentPlanCommand> validator,
            CancellationToken ct) =>
        {
            var details = ToDetails(patientId, user.ClinicId!.Value, request);
            var validation = await validator.ValidateAsync(details, ct);
            if (!validation.IsValid)
                return Results.ValidationProblem(validation.ToDictionary());

            return ToEditResponse(await handler.Handle(new UpdateTreatmentPlanCommand(planId, details), ct));
        })
        .WithName("UpdateTreatmentPlan")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        group.MapPatch("/{planId:guid}/status", async (
            Guid patientId,
            Guid planId,
            ChangeTreatmentPlanStatusRequest request,
            ICurrentUser user,
            ICommandHandler<ChangeTreatmentPlanStatusCommand, Result<TreatmentPlanDto>> handler,
            CancellationToken ct) =>
        {
            if (request.Status is not { } status)
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["status"] = ["Cần chọn trạng thái phác đồ."]
                });

            var command = new ChangeTreatmentPlanStatusCommand(user.ClinicId!.Value, patientId, planId, status);
            return ToEditResponse(await handler.Handle(command, ct));
        })
        .WithName("ChangeTreatmentPlanStatus")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        // 3. Lấy bảng tổng kết tài chính dự kiến của phác đồ
        var planGroup = endpoints.MapGroup("/api/v1/treatment-plans/{planId:guid}")
            .WithTags("TreatmentPlans")
            .RequireAuthorization();

        planGroup.MapGet("/financial-summary", async (
            Guid planId,
            [FromServices] IQueryHandler<GetTreatmentPlanFinancialSummaryQuery, Result<TreatmentPlanFinancialSummaryDto>> handler,
            CancellationToken cancellationToken) =>
        {
            var query = new GetTreatmentPlanFinancialSummaryQuery(planId);
            var result = await handler.Handle(query, cancellationToken);

            if (result.IsFailure)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Không tìm thấy phác đồ",
                    detail: result.Error!.Message);
            }

            return Results.Ok(new ApiResponse<TreatmentPlanFinancialSummaryDto>(result.Value!));
        })
        .WithName("GetTreatmentPlanFinancialSummary")
        .RequireAuthorization(DefaultPermissions.Patients.Read);

        // 4. Áp dụng mã khuyến mãi vào phác đồ
        planGroup.MapPost("/apply-promo", async (
            Guid planId,
            [FromBody] ApplyPromotionToTreatmentPlanRequest request,
            [FromServices] ICommandHandler<ApplyPromotionToTreatmentPlanCommand, Result<TreatmentPlanFinancialSummaryDto>> handler,
            [FromServices] IValidator<ApplyPromotionToTreatmentPlanCommand> validator,
            CancellationToken cancellationToken) =>
        {
            var command = new ApplyPromotionToTreatmentPlanCommand(planId, request.PromoCode);
            var validationResult = await validator.ValidateAsync(command, cancellationToken);
            if (!validationResult.IsValid)
            {
                return Results.ValidationProblem(validationResult.ToDictionary());
            }

            var result = await handler.Handle(command, cancellationToken);
            if (result.IsFailure)
            {
                var error = result.Error!;
                return error.Code switch
                {
                    "treatment_plan.not_found" => Results.Problem(
                        statusCode: StatusCodes.Status404NotFound,
                        title: "Không tìm thấy phác đồ",
                        detail: error.Message),
                    _ => Results.Problem(
                        statusCode: StatusCodes.Status400BadRequest,
                        title: "Lỗi áp dụng khuyến mãi",
                        detail: error.Message)
                };
            }

            return Results.Ok(new ApiResponse<TreatmentPlanFinancialSummaryDto>(result.Value!));
        })
        .WithName("ApplyPromotionToTreatmentPlan")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        // 5. Gỡ bỏ mã khuyến mãi khỏi phác đồ
        planGroup.MapDelete("/remove-promo", async (
            Guid planId,
            [FromServices] ICommandHandler<RemovePromotionFromTreatmentPlanCommand, Result<TreatmentPlanFinancialSummaryDto>> handler,
            CancellationToken cancellationToken) =>
        {
            var command = new RemovePromotionFromTreatmentPlanCommand(planId);
            var result = await handler.Handle(command, cancellationToken);

            if (result.IsFailure)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Không tìm thấy phác đồ",
                    detail: result.Error!.Message);
            }

            return Results.Ok(new ApiResponse<TreatmentPlanFinancialSummaryDto>(result.Value!));
        })
        .WithName("RemovePromotionFromTreatmentPlan")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        // 6. Lưu chữ ký cam kết của bệnh nhân / bác sĩ
        group.MapPost("/{planId:guid}/signatures", async (
            Guid patientId,
            Guid planId,
            [FromBody] SignTreatmentPlanRequest request,
            [FromServices] ICurrentUser currentUser,
            [FromServices] ICommandHandler<SignTreatmentPlanCommand, Result<bool>> handler,
            [FromServices] IValidator<SignTreatmentPlanCommand> validator,
            CancellationToken cancellationToken) =>
        {
            var command = new SignTreatmentPlanCommand(
                currentUser.ClinicId!.Value,
                patientId,
                planId,
                request.PatientSignatureBase64,
                request.DoctorSignatureBase64,
                request.ConsentNotes);

            var validationResult = await validator.ValidateAsync(command, cancellationToken);
            if (!validationResult.IsValid)
            {
                return Results.ValidationProblem(validationResult.ToDictionary());
            }

            var result = await handler.Handle(command, cancellationToken);
            if (result.IsFailure)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Không tìm thấy phác đồ",
                    detail: result.Error!.Message);
            }

            return Results.Ok(new ApiResponse<bool>(true));
        })
        .WithName("SignTreatmentPlan")
        .RequireAuthorization(DefaultPermissions.Patients.Update);

        // 7. Xuất file PDF kế hoạch điều trị & phiếu cam kết
        group.MapGet("/{planId:guid}/export-pdf", async (
            Guid patientId,
            Guid planId,
            [FromServices] ICurrentUser currentUser,
            [FromServices] IQueryHandler<ExportTreatmentPlanPdfQuery, Result<ExportTreatmentPlanPdfResult>> handler,
            CancellationToken cancellationToken) =>
        {
            var query = new ExportTreatmentPlanPdfQuery(
                currentUser.ClinicId!.Value,
                patientId,
                planId);

            var result = await handler.Handle(query, cancellationToken);
            if (result.IsFailure)
            {
                return Results.Problem(
                    statusCode: StatusCodes.Status404NotFound,
                    title: "Không thể xuất PDF",
                    detail: result.Error!.Message);
            }

            return Results.File(result.Value!.Content, "application/pdf", result.Value.FileName);
        })
        .WithName("ExportTreatmentPlanPdf")
        .RequireAuthorization(DefaultPermissions.Patients.Read);

        return endpoints;
    }

    private static CreateTreatmentPlanCommand ToDetails(Guid patientId, Guid clinicId, CreateTreatmentPlanRequest request) =>
        new(patientId, clinicId, request.Name, request.EstimatedCost, request.StartDate,
            request.EndDate, request.DoctorId, request.Notes, request.AssistantName);

    private static IResult ToEditResponse(Result<TreatmentPlanDto> result) =>
        result.IsSuccess
            ? Results.Ok(result.Value)
            : Results.Problem(statusCode: 404, detail: result.Error!.Message);

    public sealed record ChangeTreatmentPlanStatusRequest(TreatmentPlanStatus? Status);
}
