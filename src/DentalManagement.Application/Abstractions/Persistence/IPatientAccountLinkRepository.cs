using System.Text.Json.Serialization;

namespace DentalManagement.Application.Abstractions.Persistence;

/// <summary>Quan hệ giữa tài khoản cổng bệnh nhân và hồ sơ bệnh nhân.</summary>
[JsonConverter(typeof(JsonStringEnumConverter))]
public enum PortalProfileRelationship
{
    Self = 0,
    Child = 1,
    Parent = 2,
    Spouse = 3,
    Other = 4
}

/// <summary>
/// Liên kết giữa một danh tính tài khoản (email/Google) và một hồ sơ bệnh nhân.
/// Một tài khoản có thể có nhiều liên kết ở nhiều chi nhánh.
/// </summary>
public sealed record PatientAccountLink(
    Guid Id,
    string AccountSubjectHash,
    PatientIdentityProvider Provider,
    Guid PatientId,
    Guid ClinicId,
    PortalProfileRelationship Relationship,
    string? ConsentVersion,
    DateTimeOffset? ConsentAt,
    DateTimeOffset CreatedAt,
    Guid? CreatedBy,
    DateTimeOffset? VerifiedAt,
    Guid? VerifiedBy,
    DateTimeOffset? LastUsedAt);

public interface IPatientAccountLinkRepository
{
    Task<IReadOnlyList<PatientAccountLink>> GetByAccountAsync(string accountSubjectHash, CancellationToken ct);
    Task<IReadOnlyList<PatientAccountLink>> GetByPatientAsync(Guid clinicId, Guid patientId, CancellationToken ct);
    Task<PatientAccountLink?> FindAsync(string accountSubjectHash, Guid patientId, CancellationToken ct);

    /// <summary>Thêm liên kết. Ném <see cref="DuplicateIdentityException"/> nếu liên kết đã tồn tại.</summary>
    Task CreateAsync(PatientAccountLink link, CancellationToken ct);

    Task TouchAsync(string accountSubjectHash, Guid patientId, DateTimeOffset now, CancellationToken ct);
    Task<bool> DeleteAsync(string accountSubjectHash, Guid patientId, CancellationToken ct);
    Task DeleteByPatientAsync(Guid clinicId, Guid patientId, CancellationToken ct);
}
