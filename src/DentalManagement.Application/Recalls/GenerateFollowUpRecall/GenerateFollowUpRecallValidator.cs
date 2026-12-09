using FluentValidation;

namespace DentalManagement.Application.Recalls.GenerateFollowUpRecall;

public sealed class GenerateFollowUpRecallValidator : AbstractValidator<GenerateFollowUpRecallCommand>
{
    public GenerateFollowUpRecallValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty();
        RuleFor(x => x.TreatmentStepId).NotEmpty();
        RuleFor(x => x.IntervalDays).InclusiveBetween(1, 1825);
    }
}
