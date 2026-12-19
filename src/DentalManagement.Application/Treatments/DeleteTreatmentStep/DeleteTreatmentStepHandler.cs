using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Promotions.Common;
using DentalManagement.Application.Promotions.Queries.ValidateDiscountPromo;
using DentalManagement.Application.Treatments.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Treatments.DeleteTreatmentStep;

public sealed class DeleteTreatmentStepHandler : ICommandHandler<DeleteTreatmentStepCommand, Result<bool>>
{
    private readonly ITreatmentStepRepository _treatmentSteps;
    private readonly ITreatmentPlanRepository _treatmentPlans;
    private readonly IQueryHandler<ValidateDiscountPromoQuery, Result<DiscountValidationResultDto>> _validatePromoHandler;
    private readonly IDiscountPromoRepository _promotions;
    private readonly ITransactionRunner _transactionRunner;

    public DeleteTreatmentStepHandler(
        ITreatmentStepRepository treatmentSteps,
        ITreatmentPlanRepository treatmentPlans,
        IQueryHandler<ValidateDiscountPromoQuery, Result<DiscountValidationResultDto>> validatePromoHandler,
        IDiscountPromoRepository promotions,
        ITransactionRunner transactionRunner)
    {
        _treatmentSteps = treatmentSteps;
        _treatmentPlans = treatmentPlans;
        _validatePromoHandler = validatePromoHandler;
        _promotions = promotions;
        _transactionRunner = transactionRunner;
    }

    public async Task<Result<bool>> Handle(
        DeleteTreatmentStepCommand command,
        CancellationToken cancellationToken)
    {
        var step = await _treatmentSteps.GetByIdAsync(command.StepId, cancellationToken);
        if (step is null)
        {
            return Result<bool>.Failure(
                "treatment_step.not_found",
                "Không tìm thấy thông tin hạng mục điều trị.");
        }

        var plan = await _treatmentPlans.GetByIdAsync(step.TreatmentPlanId, cancellationToken);

        await _transactionRunner.RunAsync(async () =>
        {
            await _treatmentSteps.DeleteAsync(command.StepId, cancellationToken);
            if (plan is not null)
            {
                await TreatmentFinancialCalculator.SyncPlanFinancialsAsync(
                    plan,
                    _treatmentSteps,
                    _treatmentPlans,
                    _validatePromoHandler,
                    cancellationToken,
                    _promotions);
            }
        }, cancellationToken);

        return Result<bool>.Success(true);
    }
}
