using FluentValidation;

namespace DentalManagement.Application.Reports.FinancialDashboard;

public sealed class FinancialDashboardValidator : AbstractValidator<GetFinancialDashboardQuery>
{
    public FinancialDashboardValidator()
    {
        RuleFor(x => x.ClinicId).NotEqual(Guid.Empty).WithMessage("ClinicId is required.");

        // Validate preset against allowed values
        RuleFor(x => x.Preset).Must(BeValidPreset).WithMessage("Invalid preset value.");

        // If custom, From and To must be provided
        RuleFor(x => x)
            .Custom((query, context) =>
            {
                if (query.Preset == "custom" && (!query.From.HasValue || !query.To.HasValue))
                    context.AddFailure("From and To are required when preset is 'custom'.");
                if (query.From.HasValue && query.To.HasValue && query.From > query.To)
                    context.AddFailure("From must be less than or equal to To.");
            });

        // Validate From <= To
        RuleFor(x => x)
            .Custom((query, context) =>
            {
                if (query.From.HasValue && query.To.HasValue && query.From > query.To)
                    context.AddFailure("From must be less than or equal to To.");
            });
    }

    private static bool BeValidPreset(string preset)
    {
        return preset switch
        {
            "today" => true,
            "last7days" => true,
            "thisMonth" => true,
            "lastMonth" => true,
            "thisYear" => true,
            "custom" => true,
            _ => false
        };
    }
}
