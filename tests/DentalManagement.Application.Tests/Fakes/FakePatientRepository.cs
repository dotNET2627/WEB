using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Patients;
using DentalManagement.Domain.Patients;

namespace DentalManagement.Application.Tests.Fakes;

/// <summary>In-memory <see cref="IPatientRepository"/> for unit tests.</summary>
internal sealed class FakePatientRepository : IPatientRepository, IPatientDoctorDirectory
{
    public Dictionary<(Guid ClinicId, Guid DoctorId), string> DoctorNames { get; } = [];

    public Task<IReadOnlyDictionary<Guid, string>> GetNamesAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken ct) =>
        Task.FromResult<IReadOnlyDictionary<Guid, string>>(DoctorNames
            .Where(entry => entry.Key.ClinicId == clinicId && ids.Contains(entry.Key.DoctorId))
            .ToDictionary(entry => entry.Key.DoctorId, entry => entry.Value));

    public List<Patient> Patients { get; } = [];

    public Task<bool> SetMissingEmailAsync(Guid id, string email, CancellationToken ct)
    {
        var patient = Patients.Single(p => p.Id == id);
        if (patient.Email is not null) return Task.FromResult(false);
        patient.SetEmail(email);
        return Task.FromResult(true);
    }

    public Task<Patient?> FindByCodeAsync(string code, CancellationToken ct) =>
        Task.FromResult(Patients.SingleOrDefault(p => p.PatientCode == code));

    public bool FailUpdateMedicalHistory { get; set; }
    public bool FailUpdateOdontogram { get; set; }

    public Task<Patient?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
        Task.FromResult(Patients.FirstOrDefault(patient => patient.Id == id));

    public Task<Patient?> GetByIdAsync(Guid clinicId, Guid id, CancellationToken cancellationToken) =>
        Task.FromResult(Patients.FirstOrDefault(patient =>
            patient.Id == id && patient.HasClinic(clinicId)));

    public Task<IReadOnlyList<Patient>> GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken cancellationToken)
    {
        var patientIds = ids.ToHashSet();
        return Task.FromResult<IReadOnlyList<Patient>>(Patients.Where(patient =>
            patient.HasClinic(clinicId) && patientIds.Contains(patient.Id)).ToList());
    }

    public Task<bool> PatientCodeExistsAsync(string patientCode, CancellationToken cancellationToken) =>
        Task.FromResult(Patients.Any(patient => patient.PatientCode == patientCode.Trim()));

    public Task<Patient?> FindByPhoneAndDateOfBirthAsync(
        string phoneNumber, DateOnly dateOfBirth, CancellationToken cancellationToken)
    {
        var normalized = MobilePhone.Normalize(phoneNumber);
        return Task.FromResult(Patients.FirstOrDefault(patient =>
            normalized is not null &&
            MobilePhone.Normalize(patient.PhoneNumber) == normalized &&
            patient.DateOfBirth == dateOfBirth));
    }

    public Task AddAsync(Patient patient, CancellationToken cancellationToken)
    {
        Patients.Add(patient);
        return Task.CompletedTask;
    }

    public Task ReplaceAsync(Patient patient, CancellationToken cancellationToken)
    {
        var index = Patients.FindIndex(existing => existing.Id == patient.Id);
        if (index >= 0)
        {
            Patients[index] = patient;
        }

        return Task.CompletedTask;
    }

    public Task<PagedResult<Patient>> GetPageAsync(
        Guid clinicId, PagedQuery paging, string? search, CancellationToken cancellationToken)
    {
        var items = Patients.Where(patient => patient.HasClinic(clinicId)).ToArray();
        return Task.FromResult(new PagedResult<Patient>(
            items, paging.NormalizedPage, paging.NormalizedPageSize, items.Length));
    }

    public Task<bool> UpdateProfileAsync(Patient patient, CancellationToken cancellationToken, Guid? assignmentClinicId = null) =>
        Task.FromResult(Find(patient.Id) is not null);

    public Task<bool> UpdateMedicalHistoryAsync(Patient patient, CancellationToken cancellationToken) =>
        Task.FromResult(!FailUpdateMedicalHistory && Find(patient.Id) is not null);

    public Task<bool> UpdateOdontogramAsync(Patient patient, CancellationToken cancellationToken) =>
        Task.FromResult(!FailUpdateOdontogram && Find(patient.Id) is not null);

    public Task<bool> AddClinicAsync(
        Guid patientId, PatientClinicMembership membership, CancellationToken cancellationToken)
    {
        var patient = Find(patientId);
        return Task.FromResult(patient is not null &&
            patient.AddClinic(
                membership.ClinicId,
                membership.LegacyPatientCode,
                membership.FirstVisitAt,
                membership.AddedAt, membership.PrimaryDoctorId));
    }

    public Task<bool> UpdateVerificationAsync(Patient patient, CancellationToken cancellationToken) =>
        Task.FromResult(Find(patient.Id) is not null);

    public Task<bool> SoftDeleteAsync(Guid clinicId, Guid id, CancellationToken cancellationToken)
    {
        var patient = Find(id);
        if (patient is null || !patient.HasClinic(clinicId))
            return Task.FromResult(false);

        patient.RemoveClinic(clinicId);
        if (patient.Clinics.Count == 0)
            Patients.Remove(patient);

        return Task.FromResult(true);
    }

    private Patient? Find(Guid id) =>
        Patients.FirstOrDefault(patient => patient.Id == id);
}
