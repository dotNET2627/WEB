using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Domain.Tests;

public sealed class PatientGlobalIdentityTests
{
    [Fact]
    public void AddClinic_IsIdempotent()
    {
        var patient = new Patient(Guid.NewGuid(), "Nguyễn Văn A",
            PatientSource.Staff, PatientVerificationStatus.Verified, "BN-000001");
        var clinicId = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;

        Assert.True(patient.AddClinic(clinicId, "BN001", null, now));
        Assert.False(patient.AddClinic(clinicId, null, null, now));
        Assert.Single(patient.Clinics);
        Assert.True(patient.HasClinic(clinicId));
    }

    [Fact]
    public void Verify_PendingPatient_AssignsCodeOnce()
    {
        var patient = new Patient(Guid.NewGuid(), "Trần Thị B",
            PatientSource.Portal, PatientVerificationStatus.Pending);
        var staffId = Guid.NewGuid();

        Assert.True(patient.Verify(staffId, "BN-000002", DateTimeOffset.UtcNow));
        Assert.Equal(PatientVerificationStatus.Verified, patient.VerificationStatus);
        Assert.Equal("BN-000002", patient.PatientCode);
        Assert.Equal(staffId, patient.VerifiedBy);

        Assert.False(patient.Verify(Guid.NewGuid(), "BN-000003", DateTimeOffset.UtcNow));
        Assert.Equal("BN-000002", patient.PatientCode);
    }

    [Fact]
    public void PendingPatient_CannotHaveCode()
    {
        Assert.Throws<ArgumentException>(() => new Patient(
            Guid.NewGuid(), "Lê Văn C", PatientSource.Portal,
            PatientVerificationStatus.Pending, "BN-000003"));
    }
}
