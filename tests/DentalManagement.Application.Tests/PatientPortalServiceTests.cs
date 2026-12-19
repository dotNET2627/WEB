using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.PatientPortal;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Application.Tests;

public sealed class PatientPortalServiceTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private static readonly DateTimeOffset Now = new(2026, 12, 19, 8, 0, 0, TimeSpan.FromHours(7));

    [Fact]
    public async Task ProfileAsync_ReturnsActiveClinicsWithMembershipFlags()
    {
        var (service, patients, clinicA, clinicB, patient) = Setup();

        var profile = await service.ProfileAsync(new(patient.Id, clinicA.Id), Ct);

        Assert.NotNull(profile);
        Assert.Equal(clinicA.Id, profile!.CurrentClinicId);
        Assert.Collection(profile.Clinics,
            first => { Assert.Equal(clinicA.Id, first.Id); Assert.True(first.Joined); },
            second => { Assert.Equal(clinicB.Id, second.Id); Assert.False(second.Joined); });
    }

    [Fact]
    public async Task JoinClinicAsync_AddsMembershipOnce_AndRejectsInactiveClinic()
    {
        var (service, patients, clinicA, clinicB, patient) = Setup();
        var identity = new PatientPortalIdentity(patient.Id, clinicA.Id);

        var joined = await service.JoinClinicAsync(identity, clinicB.Id, Ct);
        var again = await service.JoinClinicAsync(identity, clinicB.Id, Ct);

        Assert.True(joined.IsSuccess);
        Assert.True(again.IsSuccess);
        Assert.Single(patients.Patients.Single().Clinics, membership => membership.ClinicId == clinicB.Id);
        var profile = await service.ProfileAsync(identity, Ct);
        Assert.True(profile!.Clinics.Single(clinic => clinic.Id == clinicB.Id).Joined);

        var inactive = new Clinic(Guid.NewGuid(), "Chi nhánh đóng", "Địa chỉ", isActive: false);
        var (inactiveService, _, _, _, inactivePatient) = Setup(extraClinics: [inactive]);
        var rejected = await inactiveService.JoinClinicAsync(new(inactivePatient.Id, clinicA.Id), inactive.Id, Ct);
        Assert.Equal("portal.clinic_unavailable", rejected.Error!.Code);
    }

    [Fact]
    public async Task BookAsync_RejectsClinicWherePatientHasNoMembership()
    {
        var (service, _, clinicA, clinicB, patient) = Setup();
        var identity = new PatientPortalIdentity(patient.Id, clinicA.Id);
        var startsAt = Now.AddDays(2);

        var result = await service.BookAsync(identity,
            new PortalBookingRequest(Guid.NewGuid(), startsAt, "Đau răng", clinicB.Id), Ct);

        Assert.True(result.IsFailure);
        Assert.Equal("portal.clinic_not_joined", result.Error!.Code);
    }

    [Fact]
    public async Task InvoicesAsync_ReturnsServiceLinesDiscountAndTotals()
    {
        var clinicId = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        var invoice = new Invoice(Guid.NewGuid(), patientId, clinicId, "HD-TEST-01");
        Assert.True(invoice.AddLine(new InvoiceLine("Trám răng Composite", 1, 500_000m, ToothNumber: "46")).IsSuccess);
        Assert.True(invoice.AddLine(new InvoiceLine("Cạo vôi + đánh bóng", 1, 200_000m)).IsSuccess);
        Assert.True(invoice.SetDiscount(discountAmount: 50_000m).IsSuccess);
        var service = new PatientPortalService(null!, null!, null!, null!, null!, null!,
            new FakeInvoiceRepository(invoice), null!, new StubClock(Now));

        var result = await service.InvoicesAsync(new PatientPortalIdentity(patientId, clinicId), new PagedQuery(1, 20), Ct);

        var item = Assert.Single(result.Items);
        Assert.Equal(invoice.Id, item.Id);
        Assert.Equal(700_000m, item.SubTotal);
        Assert.Equal(50_000m, item.DiscountAmount);
        Assert.Equal(650_000m, item.TotalAmount);
        Assert.Equal(650_000m, item.OutstandingAmount);
        Assert.Collection(item.Lines,
            first => { Assert.Equal("Trám răng Composite", first.Description); Assert.Equal(1, first.Quantity); Assert.Equal(500_000m, first.UnitPrice); Assert.Equal(500_000m, first.Amount); Assert.Equal("46", first.ToothNumber); },
            second => { Assert.Equal("Cạo vôi + đánh bóng", second.Description); Assert.Equal(200_000m, second.Amount); Assert.Null(second.ToothNumber); });
    }

    private static (PatientPortalService Service, FakePatientRepository Patients, Clinic ClinicA, Clinic ClinicB, Patient Patient) Setup(
        IReadOnlyList<Clinic>? extraClinics = null)
    {
        var clinicA = new Clinic(Guid.NewGuid(), "Nha khoa Trung tâm", "123 Lê Lợi");
        var clinicB = new Clinic(Guid.NewGuid(), "Nha khoa Thủ Đức", "45 Võ Văn Ngân");
        var clinics = new List<Clinic> { clinicA, clinicB };
        if (extraClinics is not null) clinics.AddRange(extraClinics);
        var patients = new FakePatientRepository();
        var patient = new Patient(Guid.NewGuid(), "Bệnh nhân đa chi nhánh", PatientSource.Portal, PatientVerificationStatus.Pending);
        patient.AddClinic(clinicA.Id, null, null, Now);
        patients.Patients.Add(patient);
        var service = new PatientPortalService(patients, new FakeClinicRepository(clinics), null!, null!, null!, null!, null!, null!, new StubClock(Now));
        return (service, patients, clinicA, clinicB, patient);
    }

    private sealed class FakeInvoiceRepository(params Invoice[] invoices) : IInvoiceRepository
    {
        public Task<IReadOnlyList<Invoice>> GetByClinicAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to,
            Guid? patientId, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Invoice>>(invoices
                .Where(invoice => invoice.ClinicId == clinicId && (patientId is null || invoice.PatientId == patientId))
                .ToArray());
        public Task<IReadOnlyList<UnallocatedReceipt>> GetUnallocatedAsync(Guid clinicId, Guid patientId, Guid? receiptId, CancellationToken ct) => throw new NotSupportedException();
        public Task SaveUnallocatedAsync(Guid clinicId, Guid patientId, Guid receiptId, Payment? payment, CancellationToken ct) => throw new NotSupportedException();
        public Task<Invoice?> GetByIdAsync(Guid id, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<IReadOnlyList<Invoice>> FindByTransferReferenceAsync(Guid clinicId, string reference, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<Invoice>> GetForFinancialReportAsync(Guid clinicId, DateTimeOffset? from, DateTimeOffset? to, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<bool> InvoiceNumberExistsAsync(Guid clinicId, string invoiceNumber, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<string> GenerateNextInvoiceNumberAsync(Guid clinicId, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task AddAsync(Invoice invoice, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task ReplaceAsync(Invoice invoice, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class FakeClinicRepository(IReadOnlyList<Clinic> clinics) : IClinicRepository
    {
        public Task<Clinic?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
            Task.FromResult(clinics.FirstOrDefault(clinic => clinic.Id == id));

        public Task<IReadOnlyList<Clinic>> GetAllAsync(bool activeOnly, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<Clinic>>(clinics.Where(clinic => !activeOnly || clinic.IsActive).ToArray());

        public Task<PagedResult<Clinic>> GetPagedAsync(int page, int pageSize, string? searchTerm, bool? activeOnly, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
        public Task<bool> NameExistsAsync(string name, Guid? excludeId, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
        public Task AddAsync(Clinic clinic, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task ReplaceAsync(Clinic clinic, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(Guid id, CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
