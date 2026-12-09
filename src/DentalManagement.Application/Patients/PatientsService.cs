using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Patients;
using FluentValidation;

namespace DentalManagement.Application.Patients;

/// <summary>All patient use cases. Database operations remain in IPatientRepository.</summary>
public sealed class PatientService(
    IPatientRepository patients,
    IValidator<CreatePatientCommand> validator,
    IValidator<AddMedicalHistoryCommand> historyValidator,
    IPatientCodeGenerator codeGenerator,
    IClock clock)
{
    public async Task<Result<Guid>> CreateAsync(CreatePatientCommand command, CancellationToken cancellationToken)
    {
        var validation = await validator.ValidateAsync(command, cancellationToken);
        if (!validation.IsValid)
            return Result<Guid>.Failure("patient.invalid", string.Join(" ", validation.Errors.Select(x => x.ErrorMessage)));

        var legacyCode = string.IsNullOrWhiteSpace(command.PatientCode)
            ? null
            : command.PatientCode.Trim();

        var normalizedPhone = MobilePhone.Normalize(command.PhoneNumber);
        if (normalizedPhone is not null && command.DateOfBirth is { } dateOfBirth)
        {
            var existing = await patients.FindByPhoneAndDateOfBirthAsync(
                normalizedPhone, dateOfBirth, cancellationToken);

            if (existing is not null)
            {
                if (existing.HasClinic(command.ClinicId))
                    return Result<Guid>.Success(existing.Id);

                var membership = new PatientClinicMembership(
                    command.ClinicId, legacyCode, null, clock.UtcNow);

                if (!await patients.AddClinicAsync(existing.Id, membership, cancellationToken))
                    return Result<Guid>.Failure(
                        "patient.not_found", "Không thể gắn hồ sơ vào phòng khám.");

                return Result<Guid>.Success(existing.Id);
            }
        }

        var patient = new Patient(
            Guid.NewGuid(),
            command.FullName,
            PatientSource.Staff,
            PatientVerificationStatus.Verified,
            await codeGenerator.NextAsync(cancellationToken));

        patient.UpdateContact(command.FullName, command.PhoneNumber, command.DateOfBirth);
        patient.AddClinic(command.ClinicId, legacyCode, null, clock.UtcNow);

        try
        {
            await patients.AddAsync(patient, cancellationToken);
        }
        catch (DuplicatePatientCodeException)
        {
            return Result<Guid>.Failure("patient.duplicate_code", "Mã bệnh nhân đã tồn tại.");
        }

        return Result<Guid>.Success(patient.Id);
    }

    public async Task<Result<PatientDto>> UpdateAsync(UpdatePatientCommand command, CancellationToken cancellationToken)
    {
        var validation = await validator.ValidateAsync(new CreatePatientCommand(
            command.ClinicId, command.FullName, null, command.PhoneNumber, command.DateOfBirth), cancellationToken);
        if (!validation.IsValid)
            return Result<PatientDto>.Failure("patient.invalid", string.Join(" ", validation.Errors.Select(x => x.ErrorMessage)));

        var patient = await patients.GetByIdAsync(command.ClinicId, command.Id, cancellationToken);
        if (patient is null)
            return Result<PatientDto>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

        patient.UpdateContact(command.FullName, command.PhoneNumber, command.DateOfBirth);
        if (!await patients.UpdateProfileAsync(patient, cancellationToken))
            return Result<PatientDto>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

        return Result<PatientDto>.Success(PatientDto.FromDomain(patient));
    }

    public async Task<Result<PatientDto>> VerifyAsync(
        VerifyPatientCommand command, CancellationToken cancellationToken)
    {
        var patient = await patients.GetByIdAsync(
            command.ClinicId, command.PatientId, cancellationToken);

        if (patient is null)
            return Result<PatientDto>.Failure(
                "patient.not_found", "Không tìm thấy bệnh nhân.");

        if (patient.VerificationStatus == PatientVerificationStatus.Pending)
        {
            var code = await codeGenerator.NextAsync(cancellationToken);
            if (patient.Verify(command.StaffId, code, clock.UtcNow) &&
                !await patients.UpdateVerificationAsync(patient, cancellationToken))
            {
                patient = await patients.GetByIdAsync(
                    command.ClinicId, command.PatientId, cancellationToken);

                if (patient is null)
                    return Result<PatientDto>.Failure(
                        "patient.not_found", "Không tìm thấy bệnh nhân.");
            }
        }

        return Result<PatientDto>.Success(PatientDto.FromDomain(patient));
    }

    public async Task<Result> DeleteAsync(DeletePatientCommand command, CancellationToken cancellationToken) =>
        await patients.SoftDeleteAsync(command.ClinicId, command.Id, cancellationToken)
            ? Result.Success()
            : Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

    public async Task<Result<PatientDto>> GetByIdAsync(GetPatientQuery query, CancellationToken cancellationToken)
    {
        var patient = await patients.GetByIdAsync(query.ClinicId, query.Id, cancellationToken);
        return patient is null
            ? Result<PatientDto>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.")
            : Result<PatientDto>.Success(PatientDto.FromDomain(patient));
    }

    public async Task<PagedResult<PatientDto>> GetPageAsync(GetPatientsQuery query, CancellationToken cancellationToken)
    {
        var result = await patients.GetPageAsync(query.ClinicId,
            new PagedQuery(query.Page, query.PageSize), query.Search, cancellationToken);
        return new PagedResult<PatientDto>(result.Items.Select(PatientDto.FromDomain).ToArray(),
            result.Page, result.PageSize, result.TotalCount);
    }

    // ---- Tiền sử bệnh lý (medical history) ----

    public async Task<Result<MedicalHistoryItemDto[]>> GetMedicalHistoryAsync(
        GetMedicalHistoryQuery query, CancellationToken cancellationToken)
    {
        var patient = await patients.GetByIdAsync(query.ClinicId, query.PatientId, cancellationToken);
        return patient is null
            ? Result<MedicalHistoryItemDto[]>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.")
            : Result<MedicalHistoryItemDto[]>.Success(patient.MedicalHistory
                .Select((item, index) => MedicalHistoryItemDto.FromDomain(index, item))
                .ToArray());
    }

    public async Task<Result<MedicalHistoryItemDto>> AddMedicalHistoryAsync(
        AddMedicalHistoryCommand command, CancellationToken cancellationToken)
    {
        var validation = await historyValidator.ValidateAsync(command, cancellationToken);
        if (!validation.IsValid)
            return Result<MedicalHistoryItemDto>.Failure(
                "patient.invalid", string.Join(" ", validation.Errors.Select(x => x.ErrorMessage)));

        var patient = await patients.GetByIdAsync(command.ClinicId, command.PatientId, cancellationToken);
        if (patient is null)
            return Result<MedicalHistoryItemDto>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

        var item = new MedicalHistoryItem(
            NormalizeToken(command.Type),
            command.Name.Trim(),
            string.IsNullOrWhiteSpace(command.Severity) ? null : NormalizeToken(command.Severity),
            string.IsNullOrWhiteSpace(command.Note) ? null : command.Note.Trim(),
            DateTimeOffset.UtcNow);

        patient.AddMedicalHistory(item);
        if (!await patients.UpdateMedicalHistoryAsync(patient, cancellationToken))
            return Result<MedicalHistoryItemDto>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

        return Result<MedicalHistoryItemDto>.Success(
            MedicalHistoryItemDto.FromDomain(patient.MedicalHistory.Count - 1, item));
    }

    public async Task<Result> RemoveMedicalHistoryAsync(
        RemoveMedicalHistoryCommand command, CancellationToken cancellationToken)
    {
        if (command.Index < 0)
            return Result.Failure("patient.invalid_index", "Chỉ số tiền sử bệnh lý không hợp lệ.");

        const int maxAttempts = 3;
        for (int attempt = 1; attempt <= maxAttempts; attempt++)
        {
            var patient = await patients.GetByIdAsync(command.ClinicId, command.PatientId, cancellationToken);
            if (patient is null)
                return Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

            try
            {
                patient.RemoveMedicalHistory(command.Index);
            }
            catch (ArgumentOutOfRangeException)
            {
                return Result.Failure("patient.invalid_index", "Chỉ số tiền sử bệnh lý không hợp lệ.");
            }

            if (await patients.UpdateMedicalHistoryAsync(patient, cancellationToken))
                return Result.Success();

            if (attempt == maxAttempts)
                return Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân hoặc xảy ra xung đột dữ liệu.");
        }

        return Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");
    }

    private static string NormalizeToken(string value) => value.Trim().ToLowerInvariant();
}

// Input models for the operations above.
public sealed record CreatePatientCommand(
    Guid ClinicId,
    string FullName,
    string? PatientCode,
    string? PhoneNumber,
    DateOnly? DateOfBirth);

public sealed record UpdatePatientCommand(
    Guid ClinicId, Guid Id, string FullName,
    string? PhoneNumber, DateOnly? DateOfBirth);

public sealed record VerifyPatientCommand(Guid ClinicId, Guid PatientId, Guid StaffId);

public sealed record DeletePatientCommand(Guid ClinicId, Guid Id);

public sealed record GetPatientQuery(Guid ClinicId, Guid Id);

public sealed record GetPatientsQuery(Guid ClinicId, int Page = 1, int PageSize = 20, string? Search = null);

public sealed record GetMedicalHistoryQuery(Guid ClinicId, Guid PatientId);

public sealed record AddMedicalHistoryCommand(
    Guid ClinicId,
    Guid PatientId,
    string Type,
    string Name,
    string? Severity = null,
    string? Note = null);

public sealed record RemoveMedicalHistoryCommand(Guid ClinicId, Guid PatientId, int Index);

// Shared validation for creating and updating a patient.
public sealed class CreatePatientValidator : AbstractValidator<CreatePatientCommand>
{
    public CreatePatientValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty().WithMessage("Chưa chọn phòng khám.");
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.PatientCode).MaximumLength(50);
        RuleFor(x => x.PhoneNumber).MaximumLength(20)
            .Must(phone => string.IsNullOrWhiteSpace(phone) ||
                System.Text.RegularExpressions.Regex.IsMatch(phone.Trim(), @"^\+?[0-9 ()-]{8,20}$"))
            .WithMessage("Số điện thoại không hợp lệ.");
        RuleFor(x => x.DateOfBirth)
            .Must(date => date is null || date <= DateOnly.FromDateTime(DateTime.UtcNow))
            .WithMessage("Ngày sinh không được ở tương lai.");
    }
}

// Validation for adding one medical history entry.
public sealed class AddMedicalHistoryValidator : AbstractValidator<AddMedicalHistoryCommand>
{
    public AddMedicalHistoryValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty().WithMessage("Chưa chọn phòng khám.");
        RuleFor(x => x.PatientId).NotEmpty().WithMessage("Chưa chọn bệnh nhân.");
        RuleFor(x => x.Type)
            .NotEmpty().WithMessage("Loại tiền sử bệnh lý là bắt buộc.")
            .MaximumLength(100);
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên tiền sử bệnh lý là bắt buộc.")
            .MaximumLength(200);
        RuleFor(x => x.Severity).MaximumLength(50);
        RuleFor(x => x.Note).MaximumLength(1000);
    }
}
