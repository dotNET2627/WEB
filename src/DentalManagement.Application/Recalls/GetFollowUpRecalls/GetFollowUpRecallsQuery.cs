using DentalManagement.Application.Common;
using FluentValidation;
using DentalManagement.Domain.Common;
using DentalManagement.Application.Recalls.Common;
using DentalManagement.Domain.Recalls;

namespace DentalManagement.Application.Recalls.GetFollowUpRecalls;

public sealed record GetFollowUpRecallsQuery(
    Guid ClinicId,
    FollowUpRecallStatus? Status,
    DateTimeOffset? FromDate,
    DateTimeOffset? ToDate,
    bool OverdueOnly = false) : IQuery;

public interface IQuery;

public sealed class GetFollowUpRecallsQueryValidator : AbstractValidator<GetFollowUpRecallsQuery>
{
    public GetFollowUpRecallsQueryValidator()
    {
        RuleFor(x => x.ClinicId).NotEmpty();
    }
}