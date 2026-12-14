using DentalManagement.Application.Abstractions.Persistence;

namespace DentalManagement.Application.Patients;

public interface IPatientDoctorDirectory
{
    Task<IReadOnlyDictionary<Guid, string>> GetNamesAsync(
        Guid clinicId, IEnumerable<Guid> doctorIds, CancellationToken ct);
}

public sealed class PatientDoctorDirectory(IDoctorRepository doctors, IUserRepository users)
    : IPatientDoctorDirectory
{
    public async Task<IReadOnlyDictionary<Guid, string>> GetNamesAsync(
        Guid clinicId, IEnumerable<Guid> doctorIds, CancellationToken ct)
    {
        var ids = doctorIds.Distinct().ToArray();
        if (ids.Length == 0) return new Dictionary<Guid, string>();

        var assigned = (await doctors.GetByIdsAsync(ids, ct))
            .Where(d => d.IsAssignedTo(clinicId)).ToArray();
        var names = (await users.GetByIdsAsync(assigned.Select(d => d.UserId), ct))
            .Where(u => u.IsActive && !string.IsNullOrWhiteSpace(u.FullName))
            .ToDictionary(u => u.Id, u => u.FullName);
        return assigned.Where(d => names.ContainsKey(d.UserId))
            .ToDictionary(d => d.Id, d => names[d.UserId]);
    }
}
