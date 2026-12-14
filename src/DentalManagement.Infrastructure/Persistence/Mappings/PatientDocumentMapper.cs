using DentalManagement.Domain.Patients;
using DentalManagement.Infrastructure.Persistence.Documents;

namespace DentalManagement.Infrastructure.Persistence.Mappings;

internal static class PatientDocumentMapper
{
    public static PatientDocument ToDocument(Patient patient) => new()
    {
        Id = patient.Id,
        // Legacy rollback field: first membership wins. Contract phase removes it.
        ClinicId = patient.Clinics.FirstOrDefault()?.ClinicId,
        PatientCode = patient.PatientCode,
        FullName = patient.FullName,
        PhoneNumber = patient.PhoneNumber,
        Email = patient.Email,
        PhoneNormalized = MobilePhone.Normalize(patient.PhoneNumber),
        DateOfBirth = patient.DateOfBirth,
        Source = patient.Source,
        VerificationStatus = patient.VerificationStatus,
        VerifiedAt = patient.VerifiedAt,
        VerifiedBy = patient.VerifiedBy,
        Clinics = patient.Clinics
            .Select(clinic => new PatientClinicMembershipDocument(
                clinic.ClinicId,
                clinic.LegacyPatientCode,
                clinic.FirstVisitAt,
                clinic.AddedAt) { PrimaryDoctorId = clinic.PrimaryDoctorId })
            .ToArray(),
        CreatedAt = patient.CreatedAt,
        UpdatedAt = patient.UpdatedAt,
        MedicalHistory = patient.MedicalHistory
            .Select(item => new MedicalHistoryDocument(item.Type, item.Name, item.Severity, item.Note, item.UpdatedAt))
            .ToArray(),
        Teeth = patient.Teeth
            .Select(tooth => new ToothConditionDocument(
                tooth.ToothNumber,
                tooth.Condition.ToToken(),
                tooth.Surfaces.Select(surface => surface.ToToken()).ToArray(),
                tooth.Note,
                tooth.UpdatedAt,
                tooth.UpdatedBy))
            .ToArray()
    };

    public static Patient ToDomain(PatientDocument document)
    {
        var status = document.VerificationStatus;

        // Legacy documents predate verificationStatus. A stored code means the
        // profile was already verified; a missing code means it was not.
        if (status == PatientVerificationStatus.Pending &&
            !string.IsNullOrWhiteSpace(document.PatientCode))
        {
            status = PatientVerificationStatus.Verified;
        }
        else if (status == PatientVerificationStatus.Verified &&
                 string.IsNullOrWhiteSpace(document.PatientCode))
        {
            status = PatientVerificationStatus.Pending;
        }

        var patient = new Patient(
            document.Id,
            document.FullName,
            document.Source,
            status,
            document.PatientCode,
            document.VerifiedAt,
            document.VerifiedBy);

        patient.UpdateContact(document.FullName, document.PhoneNumber, document.DateOfBirth);
        patient.SetEmail(document.Email);

        var clinics = document.Clinics ?? [];
        foreach (var clinic in clinics)
        {
            patient.AddClinic(
                clinic.ClinicId,
                clinic.LegacyPatientCode,
                clinic.FirstVisitAt,
                clinic.AddedAt,
                clinic.PrimaryDoctorId);
        }

        // Legacy documents have no clinics[] until the backfill runs.
        if (clinics.Count == 0 && document.ClinicId is { } legacyClinicId)
        {
            patient.AddClinic(
                legacyClinicId,
                document.PatientCode,
                null,
                document.CreatedAt);
        }

        foreach (var item in document.MedicalHistory ?? [])
        {
            patient.AddMedicalHistory(new MedicalHistoryItem(item.Type, item.Name, item.Severity, item.Note, item.UpdatedAt));
        }

        foreach (var tooth in document.Teeth ?? [])
        {
            if (!ToothCondition.IsValidToothNumber(tooth.ToothNumber) ||
                !ToothConditionTypeExtensions.TryParse(tooth.Condition, out var condition) ||
                !ToothSurfaceExtensions.TryParseAll(tooth.Surfaces, out var surfaces))
            {
                continue; // Skip corrupt legacy entries instead of failing the whole patient.
            }

            patient.UpsertToothCondition(new ToothCondition(
                tooth.ToothNumber, condition, surfaces, tooth.Note, tooth.UpdatedAt, tooth.UpdatedBy));
        }

        // AddMedicalHistory/UpsertToothCondition bump UpdatedAt; restore the stored audit dates last.
        patient.SetAuditDates(document.CreatedAt, document.UpdatedAt);

        return patient;
    }
}
