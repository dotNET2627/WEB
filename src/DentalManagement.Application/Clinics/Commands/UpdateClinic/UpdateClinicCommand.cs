using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Clinics.Dtos;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Common;
using FluentValidation;

namespace DentalManagement.Application.Clinics.Commands.UpdateClinic;

public sealed record UpdateClinicCommand(
    Guid Id,
    string Name,
    string Address,
    string? PhoneNumber = null,
    string? Email = null,
    string? Description = null,
    IReadOnlyDictionary<string, string>? OpeningHours = null,
    string? Logo = null,
    bool IsActive = true,
    string? Password = null,
    int? AppointmentSlotMinutes = null);

public sealed class UpdateClinicCommandValidator : AbstractValidator<UpdateClinicCommand>
{
    public UpdateClinicCommandValidator()
    {
        RuleFor(x => x.Id)
            .NotEmpty().WithMessage("ID phòng khám không hợp lệ.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên phòng khám không được để trống.")
            .MaximumLength(200).WithMessage("Tên phòng khám không vượt quá 200 ký tự.");

        RuleFor(x => x.Address)
            .NotEmpty().WithMessage("Địa chỉ phòng khám không được để trống.")
            .MaximumLength(500).WithMessage("Địa chỉ không vượt quá 500 ký tự.");

        RuleFor(x => x.PhoneNumber)
            .MaximumLength(20).WithMessage("Số điện thoại không vượt quá 20 ký tự.")
            .Matches(@"^[0-9+()\-.\s]*$").WithMessage("Số điện thoại không hợp lệ.")
            .When(x => !string.IsNullOrWhiteSpace(x.PhoneNumber));

        RuleFor(x => x.Email)
            .EmailAddress().WithMessage("Email không hợp lệ.")
            .MaximumLength(150).WithMessage("Email không vượt quá 150 ký tự.")
            .When(x => !string.IsNullOrWhiteSpace(x.Email));

        RuleFor(x => x.AppointmentSlotMinutes)
            .InclusiveBetween(Clinic.MinAppointmentSlotMinutes, Clinic.MaxAppointmentSlotMinutes)
            .WithMessage($"Thời lượng mỗi ca khám phải từ {Clinic.MinAppointmentSlotMinutes} đến {Clinic.MaxAppointmentSlotMinutes} phút.")
            .When(x => x.AppointmentSlotMinutes.HasValue);
    }
}

public sealed class UpdateClinicCommandHandler(IClinicRepository clinics, ITransactionRunner transactions,
    ClinicLoginAccount login) : ICommandHandler<UpdateClinicCommand, Result<ClinicDto>>
{
    public async Task<Result<ClinicDto>> Handle(UpdateClinicCommand command, CancellationToken cancellationToken)
    {
        try
        {
            return await transactions.ExecuteAsync(ct => SaveAsync(command, ct), cancellationToken);
        }
        catch (DuplicateIdentityException)
        {
            return Result<ClinicDto>.Failure("clinic.duplicate_email", "Email đăng nhập đã tồn tại.");
        }
    }

    private async Task<Result<ClinicDto>> SaveAsync(UpdateClinicCommand command, CancellationToken cancellationToken)
    {
        var clinic = await clinics.GetByIdAsync(command.Id, cancellationToken);
        if (clinic is null)
        {
            return Result<ClinicDto>.Failure("clinic.not_found", "Không tìm thấy thông tin phòng khám.");
        }

        if (await clinics.NameExistsAsync(command.Name, command.Id, cancellationToken))
        {
            return Result<ClinicDto>.Failure("clinic.duplicate_name", "Tên phòng khám đã được sử dụng bởi chi nhánh khác.");
        }

        var statusChanged = clinic.IsActive != command.IsActive;
        clinic.UpdateDetails(
            command.Name,
            command.Address,
            command.PhoneNumber,
            command.Email,
            command.Description,
            command.OpeningHours,
            command.Logo,
            command.AppointmentSlotMinutes);

        if (command.IsActive && !clinic.IsActive)
        {
            clinic.Activate();
        }
        else if (!command.IsActive && clinic.IsActive)
        {
            clinic.Deactivate();
        }

        var account = await login.SyncAsync(clinic, command.Password, statusChanged, cancellationToken);
        if (account.IsFailure) return Result<ClinicDto>.Failure(account.Error!.Code, account.Error.Message);
        await clinics.ReplaceAsync(clinic, cancellationToken);

        var dto = new ClinicDto(
            clinic.Id,
            clinic.Name,
            clinic.Address,
            clinic.PhoneNumber,
            clinic.Email,
            clinic.Description,
            clinic.OpeningHours,
            clinic.Logo,
            clinic.IsActive,
            clinic.CreatedAt,
            clinic.UpdatedAt,
            clinic.AppointmentSlotMinutes);

        return Result<ClinicDto>.Success(dto);
    }
}
