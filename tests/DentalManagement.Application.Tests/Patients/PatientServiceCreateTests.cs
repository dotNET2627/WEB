using DentalManagement.Application.Patients;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Application.Tests.Patients;

public sealed class PatientServiceCreateTests
{
    private static readonly Guid ClinicA = Guid.NewGuid();
    private static readonly Guid ClinicB = Guid.NewGuid();
    private static readonly DateOnly Dob = new(1990, 1, 1);

    private static PatientService CreateService(FakePatientRepository repository) =>
        new(repository, new CreatePatientValidator(), new AddMedicalHistoryValidator(),
            new StubPatientCodeGenerator(), new StubClock(DateTimeOffset.UtcNow), repository);

    [Fact]
    public async Task PrimaryDoctor_IsClinicScoped_AndOnlyChangesOnExplicitRequest()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);
        var doctor = Guid.NewGuid();
        repository.DoctorNames[(ClinicA, doctor)] = "Nguyễn Minh";
        var create = new CreatePatientCommand(ClinicA, "Nguyễn Văn A", null, "0901234567", Dob, PrimaryDoctorId: doctor);
        var id = (await service.CreateAsync(create, default)).Value;
        await service.CreateAsync(create with { ClinicId = ClinicB, PrimaryDoctorId = null }, default);
        var edit = new UpdatePatientCommand(ClinicA, id, create.FullName, create.PhoneNumber, Dob);
        Assert.True((await service.UpdateAsync(edit, default)).IsSuccess);
        var page = await service.GetPageAsync(new GetPatientsQuery(ClinicA), default);
        Assert.Equal("Nguyễn Minh", Assert.Single(page.Items).PrimaryDoctorName);
        var otherBranch = await service.GetByIdAsync(new GetPatientQuery(ClinicB, id), default);
        Assert.NotNull(otherBranch.Value);
        Assert.Null(otherBranch.Value.PrimaryDoctorId);
        Assert.True((await service.UpdateAsync(edit with { ClinicId = ClinicB, PrimaryDoctorId = doctor }, default)).IsFailure);
        var cleared = await service.UpdateAsync(edit with { ClearPrimaryDoctor = true }, default);
        Assert.NotNull(cleared.Value);
        Assert.Null(cleared.Value.PrimaryDoctorId);
        Assert.Null(cleared.Value.PrimaryDoctorName);
        var restored = await service.UpdateAsync(edit with { PrimaryDoctorId = doctor }, default);
        Assert.NotNull(restored.Value);
        Assert.Equal(doctor, restored.Value.PrimaryDoctorId);
    }

    [Fact]
    public async Task Create_SameClinic_IsIdempotent()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);
        var command = new CreatePatientCommand(
            ClinicA, "Nguyễn Văn A", null, "0901234567", Dob);

        var first = await service.CreateAsync(command, CancellationToken.None);
        var second = await service.CreateAsync(command, CancellationToken.None);

        Assert.True(first.IsSuccess);
        Assert.Equal(first.Value, second.Value);
        Assert.Single(repository.Patients);
        Assert.Single(repository.Patients[0].Clinics);
    }

    [Fact]
    public async Task Create_OtherClinic_AddsMembershipInsteadOfDuplicate()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);

        var first = await service.CreateAsync(new CreatePatientCommand(
            ClinicA, "Nguyễn Văn A", null, "0901234567", Dob), CancellationToken.None);
        var second = await service.CreateAsync(new CreatePatientCommand(
            ClinicB, "Nguyễn Văn A", null, "0901234567", Dob), CancellationToken.None);

        Assert.Equal(first.Value, second.Value);
        Assert.Single(repository.Patients);
        Assert.True(repository.Patients[0].HasClinic(ClinicA));
        Assert.True(repository.Patients[0].HasClinic(ClinicB));
    }

    [Fact]
    public async Task Create_StaffPatient_IsVerifiedWithGlobalCode()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);

        var result = await service.CreateAsync(new CreatePatientCommand(
            ClinicA, "Nguyễn Văn A", null, "0901234567", Dob), CancellationToken.None);

        Assert.True(result.IsSuccess);
        var patient = Assert.Single(repository.Patients);
        Assert.Equal(PatientVerificationStatus.Verified, patient.VerificationStatus);
        Assert.Matches(@"^BN-\d{6}$", patient.PatientCode);
    }

    [Fact]
    public async Task Verify_PendingPatient_AssignsGlobalCode()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);
        var patient = new Patient(Guid.NewGuid(), "Lê Văn C",
            PatientSource.Portal, PatientVerificationStatus.Pending);
        patient.AddClinic(ClinicA, null, null, DateTimeOffset.UtcNow);
        repository.Patients.Add(patient);

        var result = await service.VerifyAsync(new VerifyPatientCommand(
            ClinicA, patient.Id, Guid.NewGuid()), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(PatientVerificationStatus.Verified, result.Value!.VerificationStatus);
        Assert.Matches(@"^BN-\d{6}$", result.Value.PatientCode);
    }
}
