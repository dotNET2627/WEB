using DentalManagement.Application.Common;

namespace DentalManagement.Application.Recalls.GenerateFollowUpRecall;

public sealed record GenerateFollowUpRecallCommand(
    Guid ClinicId,
    Guid TreatmentStepId,
    int IntervalDays = 180) : ICommand<Result<Guid>>;
