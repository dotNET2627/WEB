using FluentValidation;

namespace DentalManagement.Application.Identity.Commands.ImpersonateClinic;

public sealed class ImpersonateClinicCommandValidator : AbstractValidator<ImpersonateClinicCommand>
{
    public ImpersonateClinicCommandValidator()
    {
        RuleFor(x => x.TargetClinicId)
            .NotEmpty().WithMessage("ID phòng khám đích không được để trống.");
    }
}