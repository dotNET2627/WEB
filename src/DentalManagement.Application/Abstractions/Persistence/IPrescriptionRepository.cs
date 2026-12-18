using DentalManagement.Application.Common;
using DentalManagement.Domain.Prescriptions;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IPrescriptionRepository
{
    Task<Prescription?> GetAsync(Guid clinicId, Guid patientId, Guid id, CancellationToken ct);
    Task<PagedResult<Prescription>> ListAsync(Guid clinicId, Guid patientId, Guid? draftDoctorId, PagedQuery query,
        CancellationToken ct, bool issuedOnly = false, Guid? draftCreatorId = null);
    Task<PagedResult<Prescription>> ListAllAsync(Guid clinicId, Guid? patientId, Guid? doctorId, string? status, PagedQuery query, CancellationToken ct,
        Guid? draftCreatorId, bool canReview);
    Task AddAsync(Prescription prescription, CancellationToken ct);
    Task ReplaceAsync(Prescription prescription, CancellationToken ct);
    Task DeleteDraftAsync(Guid clinicId, Guid patientId, Guid id, CancellationToken ct);
}
