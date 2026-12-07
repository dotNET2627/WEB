using DentalManagement.Application.Common;
using DentalManagement.Application.Recalls.Common;
using DentalManagement.Domain.Recalls;

namespace DentalManagement.Application.Recalls.GetFollowUpRecalls;

public sealed record GetFollowUpRecallsQuery(
    Guid ClinicId,
    FollowUpRecallStatus? Status,
    DateTimeOffset? FromDate,
    DateTimeOffset? ToDate,
    bool OverdueOnly = false) : IQuery<Result<IReadOnlyList<FollowUpRecallDto>>>;
