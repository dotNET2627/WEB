using DentalManagement.Application.Abstractions.Persistence;

using DentalManagement.Application.Patients;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Prescriptions;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Doctors;
using DentalManagement.Domain.Patients;
using DentalManagement.Domain.Prescriptions;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Repositories;
using DentalManagement.Infrastructure.Services;
using Microsoft.Extensions.Options;
using MongoDB.Driver;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class TreatmentProgressTests
{
    // Use an existing local replica set. No operation in this test commits its transaction.
    private sealed class LocalMongoFactAttribute : FactAttribute
    {
        public LocalMongoFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("FINANCE_TEST_MONGO")))
                Skip = "Set FINANCE_TEST_MONGO to a local replica set connection string.";
        }
    }

    private sealed class WithinSession : ITransactionRunner
    {
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);
    }

    private sealed record Staff(Guid? UserId, Guid? ClinicId, bool Prescriber = false) : ICurrentUser
    {
        public string? Email => null;
        public bool IsAuthenticated => true;
        public IReadOnlyList<string> Roles => [];
        public IReadOnlyList<string> Permissions => Prescriber
            ? [DefaultPermissions.Patients.Read, DefaultPermissions.Prescriptions.Read, DefaultPermissions.Prescriptions.Create]
            : [DefaultPermissions.Patients.Read, DefaultPermissions.Prescriptions.Read];
        public bool HasPermission(string permission) => Permissions.Contains(permission);
    }

    private sealed class TestDoctors(Guid primary, Guid replacement) : IPatientDoctorDirectory
    {
        public Task<IReadOnlyDictionary<Guid, string>> GetNamesAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken ct)
            => Task.FromResult<IReadOnlyDictionary<Guid, string>>(new Dictionary<Guid, string>
                { [primary] = "BS A", [replacement] = "BS B" });
    }

    [LocalMongoFact]
    public async Task CrudRespectsPatientClinicDoctorAndVersion()
    {
        MongoSerializationConfiguration.Configure();
        var db = new MongoDatabaseContext(Options.Create(new MongoDbOptions
        {
            ConnectionString = Environment.GetEnvironmentVariable("FINANCE_TEST_MONGO")!,
            DatabaseName = Environment.GetEnvironmentVariable("FINANCE_TEST_DB") ?? "dental_finance_test"
        }));
        var ct = CancellationToken.None;
        using var session = await db.Client.StartSessionAsync();
        session.StartTransaction();
        var sessions = new MongoSessionAccessor { Current = session };
        try
        {
            var tx = new WithinSession();
            var patients = new MongoPatientRepository(db, sessions, tx, new MongoPatientPortalAccessRepository(db, sessions));
            var doctor = Guid.NewGuid();
            var service = new TreatmentProgressService(new MongoTreatmentProgressRepository(db, sessions), patients,
                new TestDoctors(doctor, Guid.NewGuid()), tx, new MongoAuditRepository(db, sessions), new SystemClock());
            var clinic = Guid.NewGuid();
            var actor = Guid.NewGuid();
            var patient = new Patient(Guid.NewGuid(), "Test", PatientSource.Staff, PatientVerificationStatus.Verified, Guid.NewGuid().ToString("N"));
            patient.AddClinic(clinic, patient.PatientCode, null, DateTimeOffset.UtcNow, doctor);
            await patients.AddAsync(patient, ct);
            var input = new TreatmentProgressInput(new DateOnly(2026, 12, 14), doctor, "xray", " Lần này ", "Lần tới");
            var created = (await service.SaveAsync(clinic, patient.Id, actor, null, null, input, ct)).Value!;
            var entry = Assert.Single((await service.ListAsync(clinic, patient.Id, ct))!);
            Assert.Equal(created.Id, entry.Id);
            Assert.Equal("Lần này", entry.CurrentTreatment);
            Assert.Equal(input.Date, entry.Date);
            Assert.Equal("BS A", entry.DoctorName);
            Assert.Equal("xray", entry.Album);
            var orders = new MongoPrescriptionRepository(db, sessions);
            var draft = new Prescription(Guid.NewGuid(), clinic, patient.Id, doctor, null);
            Assert.True(draft.SaveDraft("Test", null, [new(null, "Test", "Unit", 1, "Test", null)], entry.Id).IsSuccess);
            await orders.AddAsync(draft, ct);
            Assert.Equal(entry.Id, (await orders.GetAsync(clinic, patient.Id, draft.Id, ct))!.TreatmentProgressId);
            Assert.Null(await orders.GetAsync(clinic, Guid.NewGuid(), draft.Id, ct));
            Assert.Null(await orders.GetAsync(Guid.NewGuid(), patient.Id, draft.Id, ct));
            var doctors = new MongoDoctorRepository(db, sessions);
            var rx = new PrescriptionService(orders, patients, doctors, new MongoUserRepository(db, sessions),
                null!, null!, null!, new SystemClock(), tx, new MongoTreatmentProgressRepository(db, sessions));
            var staff = new Staff(actor, clinic);
            var otherStaff = staff with { UserId = Guid.NewGuid() };
            var dates = new PrescriptionHeader(null, entry.Date, entry.Date.AddDays(1));
            var directions = new PrescriptionDirections("Route", "Frequency", "Dose", "Duration");
            var request = new SavePrescriptionRequest(null, "Demo", null,
                [new(null, "Demo", "Unit", 1, null, "Note", directions)], entry.Id, dates);
            Assert.True((await rx.CreateAsync(staff, patient.Id, request with
                { Header = dates with { RequestedDoctorId = Guid.NewGuid() } }, ct)).IsFailure);
            var result = await rx.CreateAsync(staff, patient.Id, request, ct);
            Assert.True(result.IsSuccess);
            var row = Assert.Single((await rx.ListAsync(staff, patient.Id, new(1, 10), ct)).Value!.Items);
            Assert.Equal(result.Value, row.Id);
            Assert.Equal(dates, row.Header);
            Assert.Equal(directions, row.Lines.Single().Directions);
            Assert.Equal(directions.Format(), row.Lines.Single().Dosage);
            Assert.True(row.CanEditDraft);
            Assert.False(row.OwnsPrescription);
            Assert.Null(row.DoctorName);
            Assert.Empty((await orders.ListAsync(clinic, patient.Id, null, new(1, 10), ct, issuedOnly: true)).Items);
            Assert.True((await rx.GetAsync(otherStaff, patient.Id, row.Id, ct)).IsFailure);
            Assert.True((await rx.UpdateAsync(otherStaff, patient.Id, row.Id, request, ct)).IsFailure);
            var edited = request with { Notes = "updated", Header = dates with { PrintDate = dates.Date },
                Lines = [request.Lines![0] with { Directions = directions with { Duration = "updated" } }] };
            Assert.True((await rx.UpdateAsync(staff, patient.Id, row.Id, edited, ct)).IsSuccess);
            var reopened = (await rx.GetAsync(staff, patient.Id, row.Id, ct)).Value!;
            Assert.Equal("updated", reopened.Notes);
            Assert.Equal(edited.Header, reopened.Header);
            Assert.Equal("updated", reopened.Lines.Single().Directions!.Duration);
            Assert.True((await rx.IssueAsync(staff, patient.Id, row.Id, ct)).IsFailure);
            var reviewer = new Staff(Guid.NewGuid(), clinic, true);
            await doctors.AddAsync(new Doctor(doctor, reviewer.UserId!.Value, Guid.NewGuid().ToString("N"), clinic), ct);
            Assert.True((await rx.UpdateAsync(reviewer, patient.Id, row.Id, request, ct)).IsSuccess);
            Assert.True((await rx.UpdateAsync(staff, patient.Id, row.Id, request, ct)).IsFailure);
            Assert.True((await rx.IssueAsync(reviewer, patient.Id, row.Id, ct)).IsSuccess);
            Assert.Equal(doctor, (await orders.GetAsync(clinic, patient.Id, row.Id, ct))!.DoctorId);
            Assert.Null(await service.ListAsync(Guid.NewGuid(), patient.Id, ct));
            Assert.True((await service.SaveAsync(clinic, patient.Id, actor, null, null, input with { Date = default }, ct)).IsFailure);
            Assert.True((await service.SaveAsync(clinic, patient.Id, actor, null, null, input with { DoctorId = Guid.NewGuid() }, ct)).IsFailure);
            var edit = input with { NextTreatment = "Updated", Album = null, DoctorId = null };
            Assert.True((await service.SaveAsync(clinic, patient.Id, actor, entry.Id, entry.Version, edit, ct)).IsSuccess);
            Assert.True((await service.DeleteAsync(clinic, patient.Id, actor, entry.Id, entry.Version, ct)).IsFailure);
            var updated = Assert.Single((await service.ListAsync(clinic, patient.Id, ct))!);
            Assert.Equal("Updated", updated.NextTreatment);
            Assert.Null(updated.DoctorName);
            var other = new Patient(Guid.NewGuid(), "An (Test)", PatientSource.Staff, PatientVerificationStatus.Verified, Guid.NewGuid().ToString("N"));
            other.AddClinic(clinic, other.PatientCode, null, DateTimeOffset.UtcNow, doctor);
            await patients.AddAsync(other, ct);
            var later = input with { Date = input.Date.AddDays(1) };
            Assert.True((await service.SaveAsync(clinic, other.Id, actor, null, null, later, ct)).IsSuccess);
            var work = await service.WorkAsync(clinic, new(PageSize: 1), ct);
            Assert.Equal(2, work.TotalCount);
            Assert.Equal(other.Id, Assert.Single(work.Items).PatientId);
            Assert.Equal(patient.Id, Assert.Single((await service.WorkAsync(clinic, new(Page: 2, PageSize: 1), ct)).Items).PatientId);
            Assert.Equal(patient.Id, (await service.WorkAsync(clinic, new(Ascending: true), ct)).Items.First().PatientId);
            Assert.Empty((await service.WorkAsync(Guid.NewGuid(), new(), ct)).Items);
            Assert.Equal(other.Id, Assert.Single((await service.WorkAsync(clinic, new(Search: "an ("), ct)).Items).PatientId);
            Assert.Equal(patient.Id, Assert.Single((await service.WorkAsync(clinic, new(Search: patient.PatientCode), ct)).Items).PatientId);
            Assert.Single((await service.WorkAsync(clinic, new(Scope: "doctor", Search: "bs a"), ct)).Items);
            Assert.Single((await service.WorkAsync(clinic, new(Scope: "next", Search: "updated"), ct)).Items);
            Assert.Single((await service.WorkAsync(clinic, new(From: input.Date, To: input.Date), ct)).Items);
            Assert.True((await service.DeleteAsync(clinic, Guid.NewGuid(), actor, entry.Id, updated.Version, ct)).IsFailure);
            Assert.True((await service.DeleteAsync(clinic, patient.Id, actor, entry.Id, updated.Version, ct)).IsSuccess);
            Assert.Empty((await service.ListAsync(clinic, patient.Id, ct))!);
            Assert.Equal(other.Id, Assert.Single((await service.WorkAsync(clinic, new(), ct)).Items).PatientId);
        }
        finally
        {
            await session.AbortTransactionAsync();
            sessions.Current = null;
        }
    }
}
