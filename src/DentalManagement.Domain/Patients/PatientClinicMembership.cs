namespace DentalManagement.Domain.Patients;

/// <summary>Một chi nhánh đã tiếp nhận bệnh nhân. Bệnh nhân là định danh toàn chuỗi.</summary>
public sealed record PatientClinicMembership(
    Guid ClinicId,
    string? LegacyPatientCode,
    DateOnly? FirstVisitAt,
    DateTimeOffset AddedAt,
    Guid? PrimaryDoctorId = null);
