using DentalManagement.Domain.Recalls;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IFollowUpRecallRepository
{
    Task<FollowUpRecall?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<FollowUpRecall?> GetByTreatmentStepIdAsync(Guid clinicId, Guid treatmentStepId, CancellationToken cancellationToken);
    Task<IReadOnlyList<FollowUpRecall>> GetByClinicAsync(
        Guid clinicId,
        FollowUpRecallStatus? status,
        DateTimeOffset? fromDate,
        DateTimeOffset? toDate,
        CancellationToken cancellationToken);
    Task AddAsync(FollowUpRecall recall, CancellationToken cancellationToken);
    Task ReplaceAsync(FollowUpRecall recall, CancellationToken cancellationToken);
}
