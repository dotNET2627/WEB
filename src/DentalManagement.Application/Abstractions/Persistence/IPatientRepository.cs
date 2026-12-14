using DentalManagement.Domain.Patients;
using DentalManagement.Application.Common;

namespace DentalManagement.Application.Abstractions.Persistence;

public interface IPatientRepository
{
    Task<Patient?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<Patient>> GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken cancellationToken);
    Task<bool> PatientCodeExistsAsync(string patientCode, CancellationToken cancellationToken);
    Task<Patient?> FindByCodeAsync(string code, CancellationToken ct);
    Task<bool> SetMissingEmailAsync(Guid id, string email, CancellationToken ct);
    Task<Patient?> FindByPhoneAndDateOfBirthAsync(string phoneNumber, DateOnly dateOfBirth, CancellationToken cancellationToken);
    Task AddAsync(Patient patient, CancellationToken cancellationToken);
    Task ReplaceAsync(Patient patient, CancellationToken cancellationToken);
    Task<Patient?> GetByIdAsync(Guid clinicId, Guid id, CancellationToken cancellationToken);
    Task<PagedResult<Patient>> GetPageAsync(Guid clinicId, PagedQuery paging, string? search, CancellationToken cancellationToken);
    Task<bool> UpdateProfileAsync(Patient patient, CancellationToken cancellationToken, Guid? assignmentClinicId = null);
    Task<bool> UpdateMedicalHistoryAsync(Patient patient, CancellationToken cancellationToken);
    Task<bool> UpdateOdontogramAsync(Patient patient, CancellationToken cancellationToken);
    Task<bool> AddClinicAsync(Guid patientId, PatientClinicMembership membership, CancellationToken cancellationToken);
    Task<bool> UpdateVerificationAsync(Patient patient, CancellationToken cancellationToken);
    Task<bool> SoftDeleteAsync(Guid clinicId, Guid id, CancellationToken cancellationToken);
}
