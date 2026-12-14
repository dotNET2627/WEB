using DentalManagement.Api.Extensions;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments.ListAppointments;
using DentalManagement.Application.Common;
using DentalManagement.Application.Patients;
using DentalManagement.Application.Patients.Odontogram;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace DentalManagement.Api.Endpoints;

public static class PatientEndpoints
{
    public static IEndpointRouteBuilder MapPatientEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints
            .MapGroup("/api/v1/patients")
            .WithTags("Patients")
            .RequireAuthorization();

        // Lấy phòng khám từ tài khoản đang đăng nhập.
        group.RequireClinic();

        group.MapGet("/treatment-progress", async (int? page, int? pageSize, string? scope, string? search,
            DateOnly? from, DateOnly? to, bool? ascending, ICurrentUser user, TreatmentProgressService service, CancellationToken ct) =>
        {
            var query = new TreatmentWorkQuery(page ?? 1, pageSize ?? 20, scope ?? "patient", search?.Trim(), from, to, ascending ?? false);
            if (query.Page < 1 || query.PageSize is < 1 or > 100 || ((long)query.Page - 1) * query.PageSize > int.MaxValue ||
                query.Scope is not ("patient" or "doctor" or "current" or "next") || query.Search?.Length > 200 || from > to)
                return Results.Problem(statusCode: 400, detail: "Kiểm tra bộ lọc, khoảng ngày và số trang.");
            return Results.Ok(await service.WorkAsync(user.ClinicId!.Value, query, ct));
        }).RequireAuthorization(DefaultPermissions.Patients.Read);

        var progress = group.MapGroup("/{patientId:guid}/treatment-progress")
            .RequireAuthorization(DefaultPermissions.Patients.Read);
        progress.MapGet("", async (Guid patientId, ICurrentUser user, TreatmentProgressService service, CancellationToken ct) =>
        {
            var rows = await service.ListAsync(user.ClinicId!.Value, patientId, ct);
            return rows == null ? Results.NotFound() : Results.Ok(rows);
        });
        progress.MapPost("", async (Guid patientId, TreatmentProgressInput input, ICurrentUser user,
            TreatmentProgressService service, CancellationToken ct) =>
        {
            if (user.UserId is not Guid actor) return Results.Unauthorized();
            var result = await service.SaveAsync(user.ClinicId!.Value, patientId, actor, null, null, input, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Patients.Update);
        progress.MapPut("/{id:guid}", async (Guid patientId, Guid id, Guid version, TreatmentProgressInput input,
            ICurrentUser user, TreatmentProgressService service, CancellationToken ct) =>
        {
            if (user.UserId is not Guid actor) return Results.Unauthorized();
            var result = await service.SaveAsync(user.ClinicId!.Value, patientId, actor, id, version, input, ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Patients.Update);
        progress.MapDelete("/{id:guid}", async (Guid patientId, Guid id, Guid version, ICurrentUser user,
            TreatmentProgressService service, CancellationToken ct) =>
        {
            if (user.UserId is not Guid actor) return Results.Unauthorized();
            var result = await service.DeleteAsync(user.ClinicId!.Value, patientId, actor, id, version, ct);
            return result.IsSuccess ? Results.NoContent() : ToProblem(result.Error!);
        }).RequireAuthorization(DefaultPermissions.Patients.Update);

        // Danh sách, phân trang và tìm kiếm.
        group.MapGet("", async (
            int? page,
            int? pageSize,
            string? search,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            CancellationToken ct) =>
        {
            if (page is < 1 ||
                pageSize is < 1 or > 100 ||
                search?.Length > 200 ||
                ((long)(page ?? 1) - 1) * (pageSize ?? 20) > int.MaxValue)
            {
                return Results.Problem(
                    statusCode: 400,
                    title: "Tham số không hợp lệ",
                    detail: "page >= 1; pageSize từ 1 đến 100; search tối đa 200 ký tự.");
            }

            var result = await service.GetPageAsync(
                new GetPatientsQuery(
                    user.ClinicId!.Value,
                    page ?? 1,
                    pageSize ?? 20,
                    search),
                ct);

            return Results.Ok(result);
        })
        .WithName("GetPatients")
        .RequireAuthorization(DefaultPermissions.Patients.Read)
        .Produces<PagedResult<PatientDto>>()
        .ProducesProblem(400);

        group.MapGet("/{id:guid}/appointments", async (
            Guid id,
            int? page,
            int? pageSize,
            ICurrentUser user,
            IQueryHandler<ListPatientAppointmentsQuery, Result<PagedResult<PatientAppointmentDto>>> handler,
            CancellationToken ct) =>
        {
            var paging = new PagedQuery(page ?? 1, pageSize ?? 20);
            if (paging.Page < 1 || paging.PageSize is < 1 or > 100 ||
                ((long)paging.Page - 1) * paging.PageSize > int.MaxValue)
                return Results.Problem(statusCode: 400, detail: "page >= 1; pageSize từ 1 đến 100.");

            var result = await handler.Handle(new ListPatientAppointmentsQuery(user.ClinicId!.Value, id, paging), ct);
            return result.IsSuccess ? Results.Ok(result.Value) : ToProblem(result.Error!);
        })
        .WithName("GetPatientAppointments")
        .RequireAuthorization(DefaultPermissions.Patients.Read, DefaultPermissions.Appointments.Read)
        .Produces<PagedResult<PatientAppointmentDto>>()
        .ProducesProblem(400)
        .ProducesProblem(404);

        // Chi tiết bệnh nhân.
        group.MapGet("/{id:guid}", async (
            Guid id,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            [FromServices] IAuditRepository audit,
            [FromServices] IClock clock,
            HttpContext context,
            CancellationToken ct) =>
        {
            var result = await service.GetByIdAsync(
                new GetPatientQuery(user.ClinicId!.Value, id), ct);

            if (result.IsFailure) return ToProblem(result.Error!);
            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, user.UserId!.Value,
                context.Connection.RemoteIpAddress?.ToString(), "patient.read_detail", "patient", id,
                null, null, null, user.ClinicId), ct);
            context.Response.Headers.CacheControl = "private, no-store";
            return Results.Ok(result.Value);
        })
        .WithName("GetPatient")
        .RequireAuthorization(DefaultPermissions.Patients.Read)
        .Produces<PatientDto>()
        .ProducesProblem(404);

        // Thêm bệnh nhân.
        group.MapPost("", async (
            CreatePatientRequest request,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            CancellationToken ct) =>
        {
            if (request.PrimaryDoctorId.HasValue && !user.HasPermission(DefaultPermissions.Doctors.Read))
                return Results.Forbid();
            var result = await service.CreateAsync(
                new CreatePatientCommand(
                    user.ClinicId!.Value,
                    request.FullName,
                    request.PatientCode,
                    request.PhoneNumber,
                    request.DateOfBirth, request.Email, request.PrimaryDoctorId),
                ct);

            return result.IsSuccess
                ? Results.Created(
                    $"/api/v1/patients/{result.Value}",
                    new PatientCreatedResponse(result.Value))
                : ToProblem(result.Error!);
        })
        .WithName("CreatePatient")
        .RequireAuthorization(DefaultPermissions.Patients.Create)
        .Produces<PatientCreatedResponse>(201)
        .ProducesProblem(400)
        .ProducesProblem(409);

        // Sửa bệnh nhân.
        group.MapPut("/{id:guid}", async (
            Guid id,
            UpdatePatientRequest request,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            CancellationToken ct) =>
        {
            // This address becomes the second factor for access to a medical record.
            if (request.Email is not null && !user.HasPermission(DefaultPermissions.Patients.PortalAccess))
                return Results.Problem(statusCode: 403, detail: "Cần quyền quản lý cổng bệnh nhân để thay đổi email nhận mã.");
            if ((request.PrimaryDoctorId.HasValue || request.ClearPrimaryDoctor) && !user.HasPermission(DefaultPermissions.Doctors.Read))
                return Results.Forbid();
            var result = await service.UpdateAsync(
                new UpdatePatientCommand(
                    user.ClinicId!.Value,
                    id,
                    request.FullName,
                    request.PhoneNumber,
                    request.DateOfBirth, request.Email, request.PrimaryDoctorId, request.ClearPrimaryDoctor),
                ct);

            return result.IsSuccess
                ? Results.Ok(result.Value)
                : ToProblem(result.Error!);
        })
        .WithName("UpdatePatient")
        .RequireAuthorization(DefaultPermissions.Patients.Update)
        .Produces<PatientDto>()
        .ProducesProblem(400)
        .ProducesProblem(404)
        .ProducesProblem(409);

        // Xóa mềm bệnh nhân.
        group.MapDelete("/{id:guid}", async (
            Guid id,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            CancellationToken ct) =>
        {
            var result = await service.DeleteAsync(
                new DeletePatientCommand(user.ClinicId!.Value, id), ct);

            return result.IsSuccess
                ? Results.NoContent()
                : ToProblem(result.Error!);
        })
        .WithName("DeletePatient")
        .RequireAuthorization(DefaultPermissions.Patients.Delete)
        .Produces(204)
        .ProducesProblem(404);

        // Xác minh hồ sơ đang chờ và cấp mã toàn chuỗi.
        group.MapPost("/{id:guid}/verify", async (
            Guid id,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            [FromServices] IAuditRepository audit,
            [FromServices] IClock clock,
            HttpContext context,
            CancellationToken ct) =>
        {
            var result = await service.VerifyAsync(
                new VerifyPatientCommand(user.ClinicId!.Value, id, user.UserId!.Value), ct);

            if (result.IsFailure) return ToProblem(result.Error!);

            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, user.UserId!.Value,
                context.Connection.RemoteIpAddress?.ToString(), "patient.verify",
                "patient", id, null, null, null, user.ClinicId), ct);

            return Results.Ok(result.Value);
        })
        .WithName("VerifyPatient")
        .RequireAuthorization(DefaultPermissions.Patients.Verify)
        .Produces<PatientDto>()
        .ProducesProblem(404);

        // ---- Tiền sử bệnh lý (medical history) ----

        // Danh sách tiền sử bệnh lý.
        group.MapGet("/{id:guid}/medical-history", async (
            Guid id,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            CancellationToken ct) =>
        {
            var result = await service.GetMedicalHistoryAsync(
                new GetMedicalHistoryQuery(user.ClinicId!.Value, id), ct);

            return result.IsSuccess
                ? Results.Ok(result.Value)
                : ToProblem(result.Error!);
        })
        .WithName("GetPatientMedicalHistory")
        .RequireAuthorization(DefaultPermissions.Patients.Read)
        .Produces<IReadOnlyList<MedicalHistoryItemDto>>()
        .ProducesProblem(404);

        // Thêm một mục tiền sử bệnh lý.
        group.MapPost("/{id:guid}/medical-history", async (
            Guid id,
            MedicalHistoryRequest request,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            CancellationToken ct) =>
        {
            var result = await service.AddMedicalHistoryAsync(
                new AddMedicalHistoryCommand(
                    user.ClinicId!.Value,
                    id,
                    request.Type,
                    request.Name,
                    request.Severity,
                    request.Notes),
                ct);

            return result.IsSuccess
                ? Results.Created($"/api/v1/patients/{id}/medical-history", result.Value)
                : ToProblem(result.Error!);
        })
        .WithName("AddPatientMedicalHistory")
        .RequireAuthorization(DefaultPermissions.Patients.Update)
        .Produces<MedicalHistoryItemDto>(201)
        .ProducesProblem(400)
        .ProducesProblem(404);

        // Xóa một mục tiền sử bệnh lý theo chỉ số.
        group.MapDelete("/{id:guid}/medical-history/{index:int}", async (
            Guid id,
            int index,
            [FromServices] ICurrentUser user,
            [FromServices] PatientService service,
            CancellationToken ct) =>
        {
            var result = await service.RemoveMedicalHistoryAsync(
                new RemoveMedicalHistoryCommand(user.ClinicId!.Value, id, index), ct);

            return result.IsSuccess
                ? Results.NoContent()
                : ToProblem(result.Error!);
        })
        .WithName("DeletePatientMedicalHistory")
        .RequireAuthorization(DefaultPermissions.Patients.Update)
        .Produces(204)
        .ProducesProblem(400)
        .ProducesProblem(404);

        // ---- Sơ đồ răng (odontogram) ----

        // Toàn bộ sơ đồ răng của bệnh nhân.
        group.MapGet("/{id:guid}/odontogram", async (
            Guid id,
            [FromServices] ICurrentUser user,
            [FromServices] IQueryHandler<GetOdontogramQuery, Result<IReadOnlyList<ToothConditionDto>>> handler,
            CancellationToken ct) =>
        {
            var result = await handler.Handle(
                new GetOdontogramQuery(user.ClinicId!.Value, id), ct);

            return result.IsSuccess
                ? Results.Ok(result.Value)
                : ToProblem(result.Error!);
        })
        .WithName("GetPatientOdontogram")
        .RequireAuthorization(DefaultPermissions.Patients.Read)
        .Produces<IReadOnlyList<ToothConditionDto>>()
        .ProducesProblem(404);

        // Cập nhật tình trạng một răng (healthy = xóa ghi chú của răng).
        group.MapPut("/{id:guid}/odontogram/{toothNumber:int}", async (
            Guid id,
            int toothNumber,
            ToothConditionRequest request,
            [FromServices] ICurrentUser user,
            [FromServices] ICommandHandler<UpdateToothConditionCommand, Result<ToothConditionDto>> handler,
            [FromServices] IValidator<UpdateToothConditionCommand> validator,
            CancellationToken ct) =>
        {
            var command = new UpdateToothConditionCommand(
                user.ClinicId!.Value,
                id,
                toothNumber,
                request.Condition,
                request.Surfaces,
                request.Notes,
                user.UserId?.ToString());

            var validation = await validator.ValidateAsync(command, ct);
            if (!validation.IsValid)
                return Results.ValidationProblem(validation.ToDictionary());

            var result = await handler.Handle(command, ct);

            return result.IsSuccess
                ? Results.Ok(result.Value)
                : ToProblem(result.Error!);
        })
        .WithName("UpdatePatientToothCondition")
        .RequireAuthorization(DefaultPermissions.Patients.Update)
        .Produces<ToothConditionDto>()
        .ProducesProblem(400)
        .ProducesProblem(404);

        return endpoints;
    }

    private static IResult ToProblem(Error error)
    {
        return Results.Problem(
            statusCode: error.Code switch
            {
                "patient.not_found" => 404,
                "patient.duplicate_code" => 409,
                "progress.stale" => 409,
                _ => 400
            },
            title: "Không thể xử lý bệnh nhân",
            detail: error.Message,
            extensions: new Dictionary<string, object?>
            {
                ["code"] = error.Code
            });
    }
}

public sealed record CreatePatientRequest(
    string FullName,
    string? PatientCode = null,
    string? PhoneNumber = null,
    DateOnly? DateOfBirth = null, string? Email = null, Guid? PrimaryDoctorId = null);

public sealed record UpdatePatientRequest(
    string FullName,
    string? PhoneNumber = null,
    DateOnly? DateOfBirth = null, string? Email = null, Guid? PrimaryDoctorId = null, bool ClearPrimaryDoctor = false);

public sealed record PatientCreatedResponse(Guid Id);

/// <summary>Body for POST /patients/{id}/medical-history (extra client fields such as id/createdAt are ignored).</summary>
public sealed record MedicalHistoryRequest(
    string Type,
    string Name,
    string? Severity = null,
    string? Notes = null);

/// <summary>Body for PUT /patients/{id}/odontogram/{toothNumber}.</summary>
public sealed record ToothConditionRequest(
    string Condition,
    IReadOnlyList<string>? Surfaces = null,
    string? Notes = null);
