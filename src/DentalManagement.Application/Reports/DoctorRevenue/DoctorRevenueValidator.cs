using FluentValidation;

namespace DentalManagement.Application.Reports.DoctorRevenue;

public sealed class DoctorRevenueValidator : AbstractValidator<GetDoctorRevenueQuery>
{
    public DoctorRevenueValidator()
    {
        RuleFor(x => x.ClinicId).NotEqual(Guid.Empty).WithMessage("ClinicId is required.");
        RuleFor(x => x.Preset).Must(BeValidPreset).WithMessage("Invalid preset value.");

        RuleFor(x => x)
            .Custom((query, context) =>
            {
                var hasDateOnly = query.FromDate.HasValue && query.ToDate.HasValue;
                var hasOffsets = query.From.HasValue && query.To.HasValue;
                if (query.Preset == "custom" && !hasDateOnly && !hasOffsets)
                    context.AddFailure("From and To are required when preset is 'custom'.");
                if (query.FromDate.HasValue && query.ToDate.HasValue && query.FromDate > query.ToDate)
                    context.AddFailure("From must be less than or equal to To.");
                if (query.From.HasValue && query.To.HasValue && query.From > query.To)
                    context.AddFailure("From must be less than or equal to To.");
                if (query.DoctorId.HasValue && query.DoctorId.Value == Guid.Empty)
                    context.AddFailure("DoctorId must not be empty.");
            });
    }

    private static bool BeValidPreset(string? preset) => preset switch
    {
        "today" or "last7days" or "thisMonth" or "lastMonth" or "thisYear" or "custom" => true,
        _ => false
    };
}
