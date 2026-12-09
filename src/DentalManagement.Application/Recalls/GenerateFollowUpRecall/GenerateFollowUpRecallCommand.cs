using DentalManagement.Application.Common;
using FluentValidation;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Recalls.GenerateFollowUpRecall;

public sealed record GenerateFollowUpRecallCommand(
    Guid ClinicId,
    Guid TreatmentStepId,
    int IntervalDays = 180) : ICommand;

public interface ICommand;

public sealed class GenerateFollowUpRecallCommandValidator : AbstractValidator<GenerateFollowUpRecallCommand>
{
    public GenerateFollowUpRecallCommandValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty();
        RuleFor(x => x.TreatmentStepId).NotEmpty();
        RuleFor(x => x.IntervalDays).GreaterThan(0);
    }
}