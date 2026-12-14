using DentalManagement.Domain.Patients;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public sealed class PatientMappingTests
{
    [Fact]
    public void PatientDocumentMapper_RoundTripsGlobalIdentity()
    {
        var clinicA = Guid.NewGuid();
        var clinicB = Guid.NewGuid();
        var patient = new Patient(Guid.NewGuid(), "Nguyễn Văn A",
            PatientSource.Staff, PatientVerificationStatus.Verified, "BN-000001");
        patient.UpdateContact("Nguyễn Văn A", "0901234567", new DateOnly(1990, 1, 1));
        patient.AddClinic(clinicA, "BN001", new DateOnly(2025, 1, 1), DateTimeOffset.UtcNow);
        patient.AddClinic(clinicB, null, null, DateTimeOffset.UtcNow);
        var primaryDoctor = Guid.NewGuid();
        patient.SetPrimaryDoctor(clinicA, primaryDoctor);

        var document = PatientDocumentMapper.ToDocument(patient);
        var restored = PatientDocumentMapper.ToDomain(document);

        Assert.Equal("BN-000001", restored.PatientCode);
        Assert.Equal(PatientSource.Staff, restored.Source);
        Assert.Equal(PatientVerificationStatus.Verified, restored.VerificationStatus);
        Assert.Equal(2, restored.Clinics.Count);
        Assert.True(restored.HasClinic(clinicA));
        Assert.True(restored.HasClinic(clinicB));
        Assert.Equal(primaryDoctor, restored.Clinics.Single(c => c.ClinicId == clinicA).PrimaryDoctorId);
        Assert.Null(restored.Clinics.Single(c => c.ClinicId == clinicB).PrimaryDoctorId);
    }

    [Fact]
    public void PatientDocumentMapper_LegacyDocumentWithoutClinics_FallsBackToClinicId()
    {
        var clinicId = Guid.NewGuid();
        var document = new PatientDocument
        {
            Id = Guid.NewGuid(),
            ClinicId = clinicId,
            PatientCode = "BN001",
            FullName = "Bệnh nhân cũ",
            PhoneNumber = "0901234567",
            DateOfBirth = new DateOnly(1980, 2, 3),
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-10),
            UpdatedAt = DateTimeOffset.UtcNow.AddDays(-1)
        };

        var restored = PatientDocumentMapper.ToDomain(document);

        Assert.True(restored.HasClinic(clinicId));
        Assert.Equal(PatientVerificationStatus.Verified, restored.VerificationStatus);
        Assert.Equal("BN001", restored.PatientCode);
    }
}
