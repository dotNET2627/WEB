using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Invoices;
using DentalManagement.Application.Invoices.VietQr;
using DentalManagement.Application.Patients;
using DentalManagement.Application.Treatments.DeleteTreatmentPlan;
using DentalManagement.Domain.Patients;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Repositories;
using DentalManagement.Infrastructure.Services;
using Microsoft.Extensions.Options;
using MongoDB.Driver;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class PatientFinanceTests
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

    private sealed class TestStorage : DentalManagement.Application.Abstractions.Services.IFileStorage
    {
        private readonly Dictionary<string, byte[]> images = [];
        public async Task<string> SaveAsync(Stream content, string name, string type, CancellationToken ct)
        {
            using var data = new MemoryStream();
            await content.CopyToAsync(data, ct);
            var key = Guid.NewGuid().ToString("N");
            images.Add(key, data.ToArray());
            return key;
        }
        public Task<Stream?> OpenReadAsync(string key, CancellationToken ct) =>
            Task.FromResult<Stream?>(images.TryGetValue(key, out var bytes) ? new MemoryStream(bytes) : null);
        public Task DeleteAsync(string key, CancellationToken ct)
        {
            images.Remove(key);
            return Task.CompletedTask;
        }
    }

    private sealed class TestDoctors(Guid primary, Guid replacement) : IPatientDoctorDirectory
    {
        public Task<IReadOnlyDictionary<Guid, string>> GetNamesAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken ct)
            => Task.FromResult<IReadOnlyDictionary<Guid, string>>(new Dictionary<Guid, string>
                { [primary] = "BS A", [replacement] = "BS B" });
    }

    [LocalMongoFact]
    public async Task RecordSelectedStepsAndRejectStaleOrDuplicateReceipts()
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
            var plans = new MongoTreatmentPlanRepository(db, sessions);
            var steps = new MongoTreatmentStepRepository(db, sessions);
            var users = new MongoUserRepository(db, sessions);
            var primary = Guid.NewGuid();
            var replacement = Guid.NewGuid();
            var catalog = new MongoServiceRepository(db, sessions);
            var service = new PatientFinance(new MongoInvoiceRepository(db, sessions), patients, plans, steps,
                new TestDoctors(primary, replacement), users, tx,
                new SystemClock(), new TransferReconciliationOptions(), new TestStorage(), catalog,
                new MongoAuditRepository(db, sessions));
            var clinic = Guid.NewGuid();
            var actor = Guid.NewGuid();
            var now = DateTimeOffset.UtcNow;
            var patient = new Patient(Guid.NewGuid(), "Test", PatientSource.Staff, PatientVerificationStatus.Verified, Guid.NewGuid().ToString("N"));
            patient.AddClinic(clinic, patient.PatientCode, null, now, primary);
            await patients.AddAsync(patient, ct);
            var plan = new TreatmentPlan(Guid.NewGuid(), patient.Id, clinic, "Test", 0, now);
            await plans.AddAsync(plan, ct);
            await steps.AddAsync(new(Guid.NewGuid(), plan.Id, clinic, "A", cost: 100, orderIndex: 1), ct);
            await steps.AddAsync(new(Guid.NewGuid(), plan.Id, clinic, "B", cost: 300, orderIndex: 2), ct);

            var before = await service.Read(clinic, patient.Id, ct);
            var lines = Assert.Single(before!.Groups).Lines;
            var request = new CollectReceipt(Guid.NewGuid(), DateOnly.FromDateTime(now.UtcDateTime), "Cash", 80,
                "Test", null, [new(lines[1].Key, 80, "B", primary)], null);
            async Task<bool> Collect(CollectReceipt body, bool issue = true) =>
                (await service.Collect(clinic, patient.Id, actor, issue, body, ct)).IsSuccess;

            // No service, doctor or invoice is required to record money received.
            var direct = request with { RequestId = Guid.NewGuid(), Items = [], Amount = 500000, Image = "/9j/2Q==" };
            Assert.False(await Collect(direct with { Amount = 0 }));
            Assert.True(await Collect(direct, false));
            Assert.False(await Collect(direct));
            var cash = (await service.Read(clinic, patient.Id, ct))!;
            Assert.All(cash.Groups, g => Assert.Null(g.InvoiceId));
            var standalone = Assert.Single(cash.Receipts);
            Assert.Equal(500000, standalone.Amount);
            Assert.Equal(500000, standalone.UnallocatedAmount);
            Assert.Empty(standalone.Items);
            using (var image = await service.Image(clinic, patient.Id, standalone.Id, ct)) Assert.NotNull(image);
            Assert.Null(await service.Image(clinic, Guid.NewGuid(), standalone.Id, ct));
            var correction = new EditReceipt(request.Date, 600000, "Cash", "Test", "Updated", []);
            Assert.True((await Change(standalone, correction)).IsSuccess);
            Assert.False((await Change(standalone, null)).IsSuccess);
            var corrected = Assert.Single((await service.Read(clinic, patient.Id, ct))!.Receipts);
            Assert.Equal(600000, corrected.Amount);
            Assert.Equal("Updated", corrected.Note);
            Assert.True((await Change(corrected, null)).IsSuccess);

            Assert.False(await Collect(request, false));
            Assert.True(await Collect(request));
            Assert.False(await Collect(request));
            var after = await service.Read(clinic, patient.Id, ct);
            var rows = after!.Groups.SelectMany(g => g.Lines).ToDictionary(x => x.Description);
            Assert.Equal(0, rows["A"].Paid);
            Assert.Equal(80, rows["B"].Paid);
            Assert.Equal("B", Assert.Single(Assert.Single(after.Receipts).Items).Note);
            var partial = request with { RequestId = Guid.NewGuid(), Amount = 500000 };
            Assert.True(await Collect(partial, false));
            var split = (await service.Read(clinic, patient.Id, ct))!;
            var splitRow = split.Receipts.Single(r => r.Id == partial.RequestId);
            Assert.Equal(500000, splitRow.Amount);
            Assert.Equal(499920, splitRow.UnallocatedAmount);
            Assert.Equal(80, Assert.Single(splitRow.Items).Amount);
            Assert.Equal(160, split.Groups.SelectMany(g => g.Lines).Sum(l => l.Paid));
            Assert.True((await Change(splitRow, correction with { Unallocate = true })).IsSuccess);
            var detached = (await service.Read(clinic, patient.Id, ct))!;
            Assert.Equal(80, detached.Groups.SelectMany(g => g.Lines).Sum(l => l.Paid));
            var detachedRow = detached.Receipts.Single(r => r.Id == partial.RequestId);
            Assert.True((await Change(detachedRow, correction with { Items = request.Items, Amount = 80 })).IsSuccess);
            var applied = (await service.Read(clinic, patient.Id, ct))!.Receipts.Single(r => r.Id == partial.RequestId);
            Assert.Equal(0, applied.UnallocatedAmount);
            Assert.True((await Change(applied, null)).IsSuccess);
            var multi = request with { RequestId = Guid.NewGuid(), Amount = 270,
                Items = [new(lines[0].Key, 50, null, primary), new(lines[1].Key, 220, null, replacement)] };
            Assert.True(await Collect(multi));
            Assert.False(await Collect(multi with { RequestId = Guid.NewGuid() }));
            var result = await service.Read(clinic, patient.Id, ct);
            Assert.Equal(2, result!.Receipts.Count());
            Assert.Equal(350, result.Groups.SelectMany(g => g.Lines).Sum(x => x.Paid));
            Assert.Equal("BS B", result.Groups.SelectMany(g => g.Lines).Single(l => l.Description == "B").Doctor);
            Assert.Equal("BS A", result.Receipts.Single(r => r.Id == request.RequestId).Items.Single().DoctorName);
            var serviceId = Guid.NewGuid();
            await catalog.AddAsync(new(serviceId, serviceId.ToString("N"), "Dịch vụ mới", 300), ct);
            var item = new ReceiptItem($"service:{serviceId}", 80, null, replacement, 300);
            var sale = request with { RequestId = Guid.NewGuid(), Items = [item] };
            Assert.False(await Collect(sale with { Items = [item with { CatalogPrice = 100 }] }));
            Assert.False(await Collect(sale with { Items = [item with { DoctorId = Guid.NewGuid() }] }));
            Assert.False(await Collect(sale, false));
            Assert.True(await Collect(sale));
            Assert.False(await Collect(sale));
            var reloaded = await service.Read(clinic, patient.Id, ct);
            var line = reloaded!.Groups.SelectMany(g => g.Lines).Single(l => l.ServiceId == serviceId);
            Assert.Equal(300, line.UnitPrice);
            Assert.Equal(80, line.Paid);
            Assert.Equal("BS B", line.Doctor);
            Assert.Equal(primary, (await patients.GetByIdAsync(clinic, patient.Id, ct))!.Clinics.Single().PrimaryDoctorId);
            Assert.Null(await service.Read(Guid.NewGuid(), patient.Id, ct));

            var receipt = reloaded.Receipts.Single(r => r.Id == multi.RequestId);
            var editedLines = receipt.Items.Select(i => i with { Amount = 40 }).ToList();
            var edit = new EditReceipt(request.Date, 80, "Card", "Test", "Updated", editedLines);
            Task<DentalManagement.Domain.Common.Result> Change(ReceiptRow r, EditReceipt? body) =>
                service.ChangeReceipt(clinic, patient.Id, actor, r.Id, r.Version, body, ct);
            Assert.True((await Change(receipt, edit)).IsSuccess);
            Assert.False((await Change(receipt, null)).IsSuccess);
            var changed = (await service.Read(clinic, patient.Id, ct))!;
            var updated = changed.Receipts.Single(r => r.Id == receipt.Id);
            Assert.Equal(80, updated.Amount);
            Assert.Equal("Updated", updated.Note);
            Assert.Equal("Card", updated.Method);
            Assert.Equal(240, changed.Groups.SelectMany(g => g.Lines).Sum(l => l.Paid));
            Assert.False((await Change(updated, edit with { Amount = 2000,
                Items = editedLines.Select(i => i with { Amount = 1000 }).ToList() })).IsSuccess);
            // Keep the same receipt while moving a payment to another invoice and changing the doctor.
            var move = edit with { Items = [new(line.Key, 80, "Moved", primary)], Image = "/9j/2Q==" };
            Assert.False((await Change(updated, move with { Items = [new(line.Key, 80, null, Guid.NewGuid())] })).IsSuccess);
            Assert.False((await Change(updated, move with { Items = [item] })).IsSuccess);
            Assert.True((await Change(updated, move)).IsSuccess);
            var movedView = (await service.Read(clinic, patient.Id, ct))!;
            var moved = movedView.Receipts.Single(r => r.Id == receipt.Id);
            var allocation = Assert.Single(moved.Items);
            Assert.Equal(line.Key, allocation.Key);
            Assert.Equal("Moved", allocation.Note);
            Assert.Equal("BS A", allocation.DoctorName);
            Assert.True(moved.HasImage);
            Assert.Equal(160, movedView.Groups.SelectMany(g => g.Lines).Single(l => l.Key == line.Key).Paid);
            Assert.True((await Change(moved, edit)).IsSuccess);
            var reverted = (await service.Read(clinic, patient.Id, ct))!.Receipts.Single(r => r.Id == receipt.Id);
            Assert.True(reverted.HasImage);
            Assert.Equal(2, reverted.Items.Count());
            Assert.True((await Change(reverted, edit with { RemoveImage = true })).IsSuccess);
            var cleared = (await service.Read(clinic, patient.Id, ct))!.Receipts.Single(r => r.Id == receipt.Id);
            Assert.False(cleared.HasImage);
            Assert.True((await Change(cleared, null)).IsSuccess);
            var deleted = (await service.Read(clinic, patient.Id, ct))!;
            Assert.DoesNotContain(deleted.Receipts, r => r.Id == receipt.Id);
            Assert.Equal(160, deleted.Groups.SelectMany(g => g.Lines).Sum(l => l.Paid));
            Assert.Equal(3, deleted.Groups.Count);

            var legacy = new DentalManagement.Domain.Billing.Invoice(Guid.NewGuid(), patient.Id, clinic, "TEST");
            legacy.AddLine(new("Legacy", 1, 200));
            legacy.RegisterPayment(new(200, "Cash", now));
            var repository = new MongoInvoiceRepository(db, sessions);
            await repository.AddAsync(legacy, ct);
            var old = (await service.Read(clinic, patient.Id, ct))!.Receipts.Single(r => r.Amount == 200);
            Assert.Equal(200, Assert.Single(old.SuggestedItems!).Amount);
            Assert.True((await Change(old, edit with { Items = [] })).IsSuccess);
            var amended = (await service.Read(clinic, patient.Id, ct))!;
            Assert.Equal(80, amended.Groups.Single(g => g.InvoiceId == legacy.Id).Lines.Single().Paid);
            Assert.True((await Change(amended.Receipts.Single(r => r.Id == old.Id), null)).IsSuccess);
            Assert.Equal(DentalManagement.Domain.Billing.InvoiceStatus.Unpaid, (await repository.GetByIdAsync(legacy.Id, ct))!.Status);

            // Deleting one plan must not touch another plan with the same name or any issued invoices.
            var other = new TreatmentPlan(Guid.NewGuid(), patient.Id, clinic, plan.Name, 0, now);
            await plans.AddAsync(other, ct);
            var delete = new DeleteTreatmentPlanHandler(plans, null!, tx, new MongoAuditRepository(db, sessions), new SystemClock());
            var command = new DeleteTreatmentPlanCommand(clinic, patient.Id, plan.Id, actor);
            Assert.True((await delete.Handle(command with { PatientId = Guid.NewGuid() }, ct)).IsFailure);
            Assert.True((await delete.Handle(command with { ClinicId = Guid.NewGuid() }, ct)).IsFailure);
            Assert.Equal(2, (await steps.GetByTreatmentPlanIdAsync(clinic, plan.Id, ct)).Count);
            plan.ChangeStatus(TreatmentPlanStatus.Cancelled);
            await plans.ReplaceAsync(plan, ct);
            Assert.True((await delete.Handle(command, ct)).IsSuccess);
            Assert.Null(await plans.GetByIdAsync(plan.Id, ct));
            Assert.Empty(await steps.GetByTreatmentPlanIdAsync(clinic, plan.Id, ct));
            Assert.Equal(other.Id, Assert.Single(await plans.GetByPatientIdAsync(clinic, patient.Id, ct)).Id);
            Assert.True((await delete.Handle(command, ct)).IsFailure);
            Assert.True((await delete.Handle(command with { PlanId = other.Id }, ct)).IsSuccess);
            Assert.Empty(await plans.GetByPatientIdAsync(clinic, patient.Id, ct));
            var preserved = (await service.Read(clinic, patient.Id, ct))!;
            Assert.Equal(deleted.Receipts.Sum(r => r.Amount), preserved.Receipts.Sum(r => r.Amount));
            Assert.Equal(amended.Groups.Count, preserved.Groups.Count);
        }
        finally
        {
            await session.AbortTransactionAsync();
            sessions.Current = null;
        }
    }
}
