using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Patients;

public sealed class Patient : AuditableEntity
{
    private readonly List<MedicalHistoryItem> _medicalHistory = [];
    private readonly List<ToothCondition> _teeth = [];
    private readonly List<PatientClinicMembership> _clinics = [];

    public Patient(
        Guid id,
        string fullName,
        PatientSource source,
        PatientVerificationStatus verificationStatus,
        string? patientCode = null,
        DateTimeOffset? verifiedAt = null,
        Guid? verifiedBy = null)
        : base(id)
    {
        if (string.IsNullOrWhiteSpace(fullName))
        {
            throw new ArgumentException(
                "Patient full name is required.",
                nameof(fullName));
        }

        if (verificationStatus == PatientVerificationStatus.Verified &&
            string.IsNullOrWhiteSpace(patientCode))
        {
            throw new ArgumentException(
                "Verified patient requires a patient code.",
                nameof(patientCode));
        }

        if (verificationStatus == PatientVerificationStatus.Pending &&
            !string.IsNullOrWhiteSpace(patientCode))
        {
            throw new ArgumentException(
                "Pending patient cannot have a patient code.",
                nameof(patientCode));
        }

        FullName = fullName.Trim();
        Source = source;
        VerificationStatus = verificationStatus;
        PatientCode = string.IsNullOrWhiteSpace(patientCode)
            ? null
            : patientCode.Trim();
        VerifiedAt = verifiedAt;
        VerifiedBy = verifiedBy;
    }

    public PatientSource Source { get; private set; }
    public PatientVerificationStatus VerificationStatus { get; private set; }
    public DateTimeOffset? VerifiedAt { get; private set; }
    public Guid? VerifiedBy { get; private set; }
    public string? PatientCode { get; private set; }
    public string FullName { get; private set; }
    public DateOnly? DateOfBirth { get; private set; }
    public string? PhoneNumber { get; private set; }
    public string? Email { get; private set; }

    public void SetEmail(string? email)
    {
        var address = email?.Trim().ToLowerInvariant();
        Email = string.IsNullOrEmpty(address) ? null : address;
    }

    public IReadOnlyCollection<PatientClinicMembership> Clinics => _clinics.AsReadOnly();

    public IReadOnlyCollection<MedicalHistoryItem> MedicalHistory
        => _medicalHistory.AsReadOnly();

    /// <summary>Teeth with a recorded condition. Healthy teeth are absent from the list.</summary>
    public IReadOnlyCollection<ToothCondition> Teeth
        => _teeth.AsReadOnly();

    public void UpdateContact(
        string fullName,
        string? phoneNumber,
        DateOnly? dateOfBirth)
    {
        if (string.IsNullOrWhiteSpace(fullName))
        {
            throw new ArgumentException(
                "Patient full name is required.",
                nameof(fullName));
        }

        FullName = fullName.Trim();
        PhoneNumber = string.IsNullOrWhiteSpace(phoneNumber)
            ? null
            : phoneNumber.Trim();

        DateOfBirth = dateOfBirth;
        Touch();
    }

    /// <summary>
    /// Gắn bệnh nhân vào một chi nhánh. Idempotent theo <paramref name="clinicId"/>.
    /// </summary>
    public bool AddClinic(
        Guid clinicId,
        string? legacyPatientCode,
        DateOnly? firstVisitAt,
        DateTimeOffset addedAt,
        Guid? primaryDoctorId = null)
    {
        if (clinicId == Guid.Empty)
            throw new ArgumentException("Clinic is required.", nameof(clinicId));

        if (_clinics.Any(clinic => clinic.ClinicId == clinicId))
            return false;

        _clinics.Add(new PatientClinicMembership(
            clinicId,
            string.IsNullOrWhiteSpace(legacyPatientCode)
                ? null
                : legacyPatientCode.Trim(),
            firstVisitAt,
            addedAt,
            primaryDoctorId));
        Touch();
        return true;
    }

    public bool HasClinic(Guid clinicId) =>
        _clinics.Any(clinic => clinic.ClinicId == clinicId);

    public void SetPrimaryDoctor(Guid clinicId, Guid? doctorId)
    {
        var index = _clinics.FindIndex(clinic => clinic.ClinicId == clinicId);
        if (index < 0) throw new InvalidOperationException("Bệnh nhân chưa thuộc chi nhánh này.");
        _clinics[index] = _clinics[index] with { PrimaryDoctorId = doctorId };
        Touch();
    }

    public bool RemoveClinic(Guid clinicId)
    {
        var index = _clinics.FindIndex(clinic => clinic.ClinicId == clinicId);
        if (index < 0)
            return false;

        _clinics.RemoveAt(index);
        Touch();
        return true;
    }

    /// <summary>
    /// Xác minh hồ sơ đang chờ và cấp mã toàn chuỗi. Idempotent: hồ sơ đã xác minh trả false.
    /// </summary>
    public bool Verify(Guid staffId, string patientCode, DateTimeOffset now)
    {
        if (VerificationStatus == PatientVerificationStatus.Verified)
            return false;

        if (staffId == Guid.Empty)
            throw new ArgumentException("Staff is required.", nameof(staffId));

        if (string.IsNullOrWhiteSpace(patientCode))
            throw new ArgumentException("Patient code is required.", nameof(patientCode));

        VerificationStatus = PatientVerificationStatus.Verified;
        PatientCode = patientCode.Trim();
        VerifiedAt = now;
        VerifiedBy = staffId;
        Touch();
        return true;
    }

    // ---- Tiền sử bệnh lý (embedded collection) ----

    public void AddMedicalHistory(MedicalHistoryItem item)
    {
        ArgumentNullException.ThrowIfNull(item);

        _medicalHistory.Add(item);
        Touch();
    }

    public void UpdateMedicalHistory(int index, MedicalHistoryItem item)
    {
        ArgumentNullException.ThrowIfNull(item);
        EnsureHistoryIndex(index);

        _medicalHistory[index] = item;
        Touch();
    }

    public bool RemoveMedicalHistory(int index)
    {
        EnsureHistoryIndex(index);

        _medicalHistory.RemoveAt(index);
        Touch();
        return true;
    }

    // ---- Sơ đồ răng / Odontogram (embedded collection) ----

    public ToothCondition? GetTooth(int toothNumber) =>
        _teeth.FirstOrDefault(tooth => tooth.ToothNumber == toothNumber);

    /// <summary>Inserts or replaces the record for <paramref name="condition.ToothNumber"/>.</summary>
    public ToothCondition UpsertToothCondition(ToothCondition condition)
    {
        ArgumentNullException.ThrowIfNull(condition);

        var index = _teeth.FindIndex(tooth => tooth.ToothNumber == condition.ToothNumber);
        if (index >= 0)
        {
            _teeth[index] = condition;
        }
        else
        {
            _teeth.Add(condition);
        }

        Touch();
        return condition;
    }

    /// <summary>
    /// Removes the record for a tooth. Used when the tooth is marked back to healthy.
    /// Returns <c>false</c> when no record existed.
    /// </summary>
    public bool RemoveToothCondition(int toothNumber)
    {
        var index = _teeth.FindIndex(tooth => tooth.ToothNumber == toothNumber);
        if (index < 0)
        {
            return false;
        }

        _teeth.RemoveAt(index);
        Touch();
        return true;
    }

    private void EnsureHistoryIndex(int index)
    {
        if (index < 0 || index >= _medicalHistory.Count)
        {
            throw new ArgumentOutOfRangeException(
                nameof(index),
                index,
                "Medical history index is out of range.");
        }
    }
} // Kết thúc lớp Patient.

public sealed record MedicalHistoryItem(
    string Type,
    string Name,
    string? Severity,
    string? Note,
    DateTimeOffset UpdatedAt);
