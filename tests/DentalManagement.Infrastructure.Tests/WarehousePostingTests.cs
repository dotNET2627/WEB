using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Inventory.Batches.ConsumeStockFefo;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Application.Prescriptions;
using DentalManagement.Domain.Patients;
using DentalManagement.Domain.Prescriptions;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Inventory;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Repositories;
using DentalManagement.Infrastructure.Services;
using DentalManagement.Infrastructure.Transactions;
using Microsoft.Extensions.Options;
using MongoDB.Driver;
using DentalManagement.Infrastructure.Persistence.Documents;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class WarehousePostingTests
{
    private sealed class LocalMongoFactAttribute : FactAttribute
    {
        public LocalMongoFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("INVENTORY_TEST_MONGO")))
                Skip = "Set INVENTORY_TEST_MONGO to a local replica set.";
        }
    }

    private sealed class Operator : ICurrentUser
    {
        public Guid? UserId { get; } = Guid.NewGuid();
        public Guid? ClinicId { get; } = Guid.NewGuid();
        public string? Email => null;
        public bool IsAuthenticated => true;
        public IReadOnlyList<string> Roles => [];
        public IReadOnlyList<string> Permissions => ["inventory.read", "inventory.import", "inventory.export", "patients.read", "prescriptions.read", "prescriptions.dispense"];
        public bool HasPermission(string permission) => Permissions.Contains(permission);
    }

    [LocalMongoFact]
    public async Task PrescriptionDispensingPostsExactBatchesOnceOrRollsBackEverything()
    {
        MongoSerializationConfiguration.Configure();
        var name = $"dental_rx_test_{Guid.NewGuid():N}";
        var db = new MongoDatabaseContext(Options.Create(new MongoDbOptions
        {
            ConnectionString = Environment.GetEnvironmentVariable("INVENTORY_TEST_MONGO")!,
            DatabaseName = name
        }));
        var sessions = new MongoSessionAccessor();
        var transactions = new MongoTransactionRunner(db, sessions);
        var docs = new MongoStockDocumentRepository(db, sessions);
        var clinics = new MongoClinicRepository(db, sessions);
        var items = new MongoInventoryItemRepository(db, sessions);
        var batches = new MongoInventoryBatchRepository(db, sessions);
        var ledger = new MongoInventoryTransactionRepository(db, sessions);
        var patients = new MongoPatientRepository(db, sessions, transactions, new MongoPatientPortalAccessRepository(db, sessions));
        var orders = new MongoPrescriptionRepository(db, sessions);
        var clock = new SystemClock();
        var user = new Operator();
        var clinic = user.ClinicId!.Value;
        var actor = user.UserId!.Value;
        var ct = CancellationToken.None;
        var stock = new StockDocumentsService(docs, new MongoSupplierRepository(db, sessions), items, batches,
            ledger, clinics, new ConsumeStockFefoHandler(batches, ledger, transactions, clock), clock, transactions, patients, user,
            new MongoPrescriptionRepository(db, sessions), new MongoDoctorRepository(db, sessions),
            new MongoExpenseRepository(db, sessions));
        var service = new PrescriptionService(orders, patients, null!, null!, null!, items, stock, clock, transactions, null!);
        try
        {
            await clinics.AddAsync(new Clinic(clinic, "Test", "Demo"), ct);
            var patient = new Patient(Guid.NewGuid(), "Patient Test", PatientSource.Staff, PatientVerificationStatus.Verified, "BN-1");
            patient.AddClinic(clinic, patient.PatientCode, null, clock.UtcNow);
            await patients.AddAsync(patient, ct);
            var a = InventoryItem.Create(clinic, "A", "Test A", "Demo", "Box", 0, null, clock.UtcNow).Value!;
            var b = InventoryItem.Create(clinic, "B", "Test B", "Demo", "Box", 0, null, clock.UtcNow).Value!;
            await items.AddAsync(a, ct);
            b.SetMedicineDetails(new("Test", null, null));
            await items.AddAsync(b, ct);
            var today = DateOnly.FromDateTime(clock.UtcNow.UtcDateTime);
            var received = await stock.PostReceiptAsync(clinic, actor, new(Guid.NewGuid(), null, "IN", null,
                [new(a.Id, "FIRST", today.AddDays(7), 2, 100), new(a.Id, "NEXT", today.AddDays(14), 10, 150)]), ct);
            Assert.True(received.IsSuccess);
            var rx = new Prescription(Guid.NewGuid(), clinic, patient.Id, Guid.NewGuid(), null, actor);
            Assert.True(rx.SaveDraft("Test", null, [
                new(a.Id, a.Name, a.Unit, 3, "Demo", null),
                new(a.Id, a.Name, a.Unit, 1, "Demo", null),
                new(b.Id, b.Name, b.Unit, 2, "Demo", null)]).IsSuccess);
            Assert.True(rx.Issue(clock.UtcNow).IsSuccess);
            await orders.AddAsync(rx, ct);

            var failed = await service.DispenseAsync(user, patient.Id, rx.Id, ct);
            Assert.Equal("inventory.insufficient_stock", failed.Error?.Code);
            Assert.Equal(PrescriptionStatus.Issued, (await orders.GetAsync(clinic, patient.Id, rx.Id, ct))!.Status);
            Assert.Null(await docs.GetAsync(rx.Id, ct));
            Assert.Empty(await ledger.ListByClinicAsync(clinic, null, InventoryTransactionType.PrescriptionDispense, ct));
            Assert.Equal(12, (await batches.ListByItemAsync(clinic, a.Id, ct)).Sum(l => l.QuantityOnHand));

            Assert.True((await stock.PostReceiptAsync(clinic, actor, new(Guid.NewGuid(), null, "IN-2", null,
                [new(b.Id, "OTHER", today.AddDays(7), 9, 200)]), ct)).IsSuccess);
            var results = await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => service.DispenseAsync(user, patient.Id, rx.Id, ct)));
            Assert.All(results, r => Assert.True(r.IsSuccess, r.Error?.Message));
            var issue = Assert.Single((await stock.ListAsync(clinic, StockDocumentKind.Issue, new(), ct)).Items);
            Assert.Equal(StockIssuePurpose.Prescription, issue.IssuePurpose);
            Assert.Equal(rx.Id, issue.Id);
            Assert.Equal(rx.Code, issue.ExternalReference);
            Assert.Equal(patient.FullName, issue.PatientName);
            Assert.Equal(patient.Id, issue.PatientId);
            Assert.Equal(3, issue.Lines.Count);
            Assert.All(issue.Lines, line => Assert.Equal(2, line.Quantity));
            Assert.Equal(900m, issue.Lines.Sum(l => l.Quantity * l.UnitCost));
            Assert.Equal(8, (await batches.ListByItemAsync(clinic, a.Id, ct)).Sum(l => l.QuantityOnHand));
            Assert.Equal(7, (await batches.ListByItemAsync(clinic, b.Id, ct)).Sum(l => l.QuantityOnHand));
            var ledgerRows = await ledger.ListByClinicAsync(clinic, null, InventoryTransactionType.PrescriptionDispense, ct);
            Assert.Equal(6, ledgerRows.Sum(t => t.Quantity));
            Assert.All(ledgerRows, t => Assert.Equal(rx.Code, t.ReferenceCode));
            var balances = await docs.BalancesAsync(clinic, null, null, ct);
            Assert.Contains(new StockBalance(a.Id, 12, 4, 0, 8), balances);
            Assert.Contains(new StockBalance(b.Id, 9, 2, 0, 7), balances);
            var detail = await stock.GetAsync(clinic, rx.Id, ct);
            Assert.Equal(StockIssuePurpose.Prescription, detail?.IssuePurpose);
            Assert.Equal(rx.Code, detail?.ExternalReference);
            Assert.Null(await stock.GetAsync(Guid.NewGuid(), rx.Id, ct));

            SavePrescriptionRequest Request(int count) => new(null, "Test", null,
                [new(b.Id, b.Name, b.Unit, count, "Demo", null)], RequestId: Guid.NewGuid());
            async Task Verify(int count)
            {
                var balance = Assert.Single(await docs.BalancesAsync(clinic, null, null, ct), t => t.ItemId == b.Id);
                Assert.Equal(2 + count, balance.Exported);
                Assert.Equal(7 - count, balance.Remaining);
            }
            var request = Request(1);
            var created = await service.CreateAsync(user, patient.Id, request, ct);
            Assert.True(created.IsSuccess, created.Error?.Message);
            var id = created.Value;
            await Verify(0);
            Assert.Null(await docs.GetAsync(id, ct));
            Assert.Equal(id, (await service.CreateAsync(user, patient.Id, request, ct)).Value);
            var draft = await orders.GetAsync(clinic, patient.Id, id, ct);
            Assert.False(draft!.StockPosted);
            Assert.True((await service.UpdateAsync(user, patient.Id, id, Request(2), ct)).IsSuccess);
            await Verify(0);
            Assert.True((await service.PostStockAsync(user, patient.Id, id, ct)).IsSuccess);
            Assert.True((await service.PostStockAsync(user, patient.Id, id, ct)).IsSuccess);
            await Verify(2);
            Assert.Contains((await stock.ListAsync(clinic, StockDocumentKind.Issue, new(), ct, patient.Id)).Items,
                doc => doc.Id == id && doc.IssuePurpose == StockIssuePurpose.Prescription);
            Assert.Equal(PrescriptionStatus.Draft, draft.Status);
            Assert.True((await service.UpdateAsync(user, patient.Id, id, Request(3), ct)).IsSuccess);
            Assert.True((await service.UpdateAsync(user, patient.Id, id, Request(3), ct)).IsSuccess);
            await Verify(3);
            Assert.True((await service.UpdateAsync(user, patient.Id, id, Request(1), ct)).IsSuccess);
            await Verify(1);
            Assert.Equal(1, Assert.Single((await docs.GetAsync(id, ct))!.Lines).Quantity);
            Assert.True((await service.UpdateAsync(user, patient.Id, id, Request(100), ct)).IsFailure);
            var large = await service.CreateAsync(user, patient.Id, Request(100), ct);
            Assert.True(large.IsSuccess);
            Assert.True((await service.PostStockAsync(user, patient.Id, large.Value, ct)).IsFailure);
            Assert.True((await service.DeleteDraftAsync(user, patient.Id, large.Value, ct)).IsSuccess);
            Assert.Null(await orders.GetAsync(clinic, patient.Id, large.Value, ct));
            Assert.Equal(1, Assert.Single((await orders.GetAsync(clinic, patient.Id, id, ct))!.Lines).Quantity);
            await Verify(1);

            var legacy = new Prescription(Guid.NewGuid(), clinic, patient.Id, null, null, actor);
            Assert.True(legacy.SaveDraft("Test", null, [new(b.Id, b.Name, b.Unit, 1, "Demo", null)]).IsSuccess);
            await orders.AddAsync(legacy, ct);
            Assert.True((await service.PostStockAsync(user, patient.Id, legacy.Id, ct)).IsSuccess);
            Assert.True((await service.PostStockAsync(user, patient.Id, legacy.Id, ct)).IsSuccess);
            await Verify(2);
            var posted = (await orders.GetAsync(clinic, patient.Id, legacy.Id, ct))!;
            posted.AcceptDraft(Guid.NewGuid());
            Assert.True(posted.Issue(clock.UtcNow).IsSuccess);
            await transactions.ExecuteAsync(token => orders.ReplaceAsync(posted, token), ct);
            Assert.True((await service.DispenseAsync(user, patient.Id, legacy.Id, ct)).IsSuccess);
            await Verify(2);
            Assert.True((await service.DeleteDraftAsync(user, patient.Id, legacy.Id, ct)).IsFailure);
            Assert.True((await service.DeleteDraftAsync(user, patient.Id, id, ct)).IsSuccess);
            Assert.Null(await orders.GetAsync(clinic, patient.Id, id, ct));
            Assert.Equal(StockDocumentStatus.Cancelled, (await docs.GetAsync(id, ct))!.Status);
            await Verify(1);

            // Two prescriptions, a direct sale of the same medicine, and a supply share one issue.
            var firstRx = (await service.CreateAsync(user, patient.Id, Request(2), ct)).Value;
            var secondRx = (await service.CreateAsync(user, patient.Id, Request(1), ct)).Value;
            var supply = Assert.Single(await stock.MaterialLotsAsync(clinic, ct));
            var drug = Assert.Single(await stock.MaterialLotsAsync(clinic, ct, medicines: true));
            var shared = new StockIssueRequest(Guid.NewGuid(), StockIssuePurpose.Procedure, "Combined",
                [new(a.Id, 1, supply.BatchId), new(b.Id, 2, drug.BatchId, firstRx),
                 new(b.Id, 1, drug.BatchId, secondRx), new(b.Id, 1, drug.BatchId)], today, "NEXT, OTHER", patient.Id);
            var stale = shared with { Lines = [new(a.Id, 1, supply.BatchId), new(b.Id, 1, drug.BatchId, firstRx)] };
            Assert.True((await stock.PostIssueAsync(clinic, actor, stale, ct)).IsFailure);
            Assert.Null(await docs.GetAsync(shared.RequestId, ct));
            Assert.Equal(8, (await batches.GetByIdAsync(supply.BatchId, ct))!.QuantityOnHand);
            await Verify(1);
            var combined = await stock.PostIssueAsync(clinic, actor, shared, ct);
            Assert.True(combined.IsSuccess, combined.Error?.Message);
            Assert.True((await stock.PostIssueAsync(clinic, actor, shared, ct)).IsSuccess);
            Assert.True((await stock.PostIssueAsync(clinic, actor, shared with { RequestId = Guid.NewGuid() }, ct)).IsFailure);
            Assert.Equal(4, (await docs.GetAsync(shared.RequestId, ct))!.Lines.Count);
            Assert.Equal(shared.RequestId, (await orders.GetAsync(clinic, patient.Id, firstRx, ct))!.SharedIssueId);
            Assert.True((await orders.GetAsync(clinic, patient.Id, secondRx, ct))!.StockPosted);
            await Verify(5);
            Assert.True((await service.UpdateAsync(user, patient.Id, firstRx, Request(1), ct)).IsSuccess);
            await Verify(4);
            Assert.True((await service.DeleteDraftAsync(user, patient.Id, firstRx, ct)).IsSuccess);
            await Verify(3);
            var remaining = (await docs.GetAsync(shared.RequestId, ct))!.Lines;
            Assert.Equal(3, remaining.Count);
            Assert.Contains(remaining, l => l.PrescriptionId == secondRx && l.Quantity == 1);
            Assert.Equal(7, (await batches.GetByIdAsync(supply.BatchId, ct))!.QuantityOnHand);
        }
        finally
        {
            await db.Client.DropDatabaseAsync(name);
        }
    }

    [LocalMongoFact]
    public async Task StockMovesOncePerRequestAndRetainsDatesImageAndPayment()
    {
        MongoSerializationConfiguration.Configure();
        var name = $"dental_inventory_test_{Guid.NewGuid():N}";
        var db = new MongoDatabaseContext(Options.Create(new MongoDbOptions
        {
            ConnectionString = Environment.GetEnvironmentVariable("INVENTORY_TEST_MONGO")!,
            DatabaseName = name
        }));
        var sessions = new MongoSessionAccessor();
        var transactions = new MongoTransactionRunner(db, sessions);
        var docs = new MongoStockDocumentRepository(db, sessions);
        var clinics = new MongoClinicRepository(db, sessions);
        var items = new MongoInventoryItemRepository(db, sessions);
        var batches = new MongoInventoryBatchRepository(db, sessions);
        var ledger = new MongoInventoryTransactionRepository(db, sessions);
        var clock = new SystemClock();
        var user = new Operator();
        var clinic = user.ClinicId!.Value;
        var actor = user.UserId!.Value;
        var ct = CancellationToken.None;
        var patients = new MongoPatientRepository(db, sessions, transactions, new MongoPatientPortalAccessRepository(db, sessions));
        var service = new StockDocumentsService(docs, new MongoSupplierRepository(db, sessions), items, batches,
            ledger, clinics, new ConsumeStockFefoHandler(batches, ledger, transactions, clock), clock, transactions, patients, user,
            new MongoPrescriptionRepository(db, sessions), new MongoDoctorRepository(db, sessions),
            new MongoExpenseRepository(db, sessions));
        try
        {
            await clinics.AddAsync(new Clinic(clinic, "Test", "Demo"), ct);
            var item = InventoryItem.Create(clinic, "A", "Abc", "Group", "Box", 0, null, clock.UtcNow).Value!;
            item.SetCompany("Demo");
            await items.AddAsync(item, ct);
            Assert.Equal("Demo", (await items.GetByIdAsync(item.Id, ct))!.Company);
            var today = DateOnly.FromDateTime(clock.UtcNow.UtcDateTime);
            const string image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOjNqP8AAAAASUVORK5CYII=";
            var request = new StockReceiptRequest(Guid.NewGuid(), null, "NK-1", null,
                [new(item.Id, "NK-1", DateOnly.MaxValue, 12, 500)], today.AddDays(-1), false, image);
            var expiredReceipt = request with { RequestId = Guid.NewGuid(), ExternalReference = "NK-EXP",
                Lines = [new(item.Id, "NK-EXP", today.AddDays(-1), 1, 10)] };
            var expiredResult = await service.PostReceiptAsync(clinic, actor, expiredReceipt, ct);
            Assert.Equal("inventory.invalid_document", expiredResult.Error?.Code);
            Assert.Contains("hết hạn", expiredResult.Error?.Message);
            var received = await service.PostReceiptAsync(clinic, actor, request, ct);
            Assert.True(received.IsSuccess, received.Error?.Message);
            Assert.True((await service.PostReceiptAsync(clinic, actor, request, ct)).IsSuccess);
            var listed = Assert.Single((await service.ListAsync(clinic, StockDocumentKind.Receipt, new(), ct)).Items);
            Assert.False(listed.Paid);
            Assert.Equal(request.PostingDate, listed.PostingDate);
            Assert.Null(listed.ImageDataUrl);
            Assert.Equal(image, (await service.GetAsync(clinic, listed.Id, ct))!.ImageDataUrl);
            var issue = new StockIssueRequest(Guid.NewGuid(), StockIssuePurpose.Procedure, "Test",
                [new(item.Id, 3, null)], today, "XK-1");
            Assert.True((await service.PostIssueAsync(clinic, actor, issue, ct)).IsSuccess);
            var discard = new StockIssueRequest(Guid.NewGuid(), StockIssuePurpose.Disposal, "Test",
                [new(item.Id, 1, listed.Lines.Single().BatchId)], today, "XK-2");
            Assert.True((await service.PostIssueAsync(clinic, actor, discard, ct)).IsSuccess);
            var excess = issue with { RequestId = Guid.NewGuid(), Lines = [new(item.Id, 9, null)] };
            Assert.True((await service.PostIssueAsync(clinic, actor, excess, ct)).IsFailure);
            Assert.Equal(new StockBalance(item.Id, 12, 3, 1, 8), Assert.Single(await docs.BalancesAsync(clinic, null, null, ct)));
            Assert.Equal(new StockBalance(item.Id, 12, 0, 0, 12), Assert.Single(await docs.BalancesAsync(clinic, null, today.AddDays(-1), ct)));
            Assert.Empty(await docs.BalancesAsync(Guid.NewGuid(), null, null, ct));

            var patient = new Patient(Guid.NewGuid(), "Patient Test", PatientSource.Staff, PatientVerificationStatus.Verified, "BN-1");
            patient.AddClinic(clinic, patient.PatientCode, null, clock.UtcNow);
            await patients.AddAsync(patient, ct);
            var second = request with { RequestId = Guid.NewGuid(), ExternalReference = "NK-2",
                Lines = [new(item.Id, "NK-2", DateOnly.MaxValue, 4, 600)] };
            Assert.True((await service.PostReceiptAsync(clinic, actor, second, ct)).IsSuccess);
            var lots = await service.MaterialLotsAsync(clinic, ct);
            var lot = Assert.Single(lots, b => b.BatchNumber == "NK-2");
            var first = Assert.Single(lots, b => b.BatchNumber == "NK-1");
            var materials = new StockIssueRequest(Guid.NewGuid(), StockIssuePurpose.Procedure, "Test",
                [new(item.Id, 2, lot.BatchId), new(item.Id, 1, first.BatchId)], today, "XK-3", patient.Id, image);
            var failed = await service.PostIssueAsync(clinic, actor, materials with {
                Lines = [new(item.Id, 1, lot.BatchId), new(item.Id, 9, first.BatchId)] }, ct);
            Assert.True(failed.IsFailure);
            Assert.Equal(4, (await batches.GetByIdAsync(lot.BatchId, ct))!.QuantityOnHand);
            var issued = await service.PostIssueAsync(clinic, actor, materials, ct);
            Assert.True(issued.IsSuccess, issued.Error?.Message);
            Assert.True((await service.PostIssueAsync(clinic, actor, materials, ct)).IsSuccess);
            var row = Assert.Single((await service.ListAsync(clinic, StockDocumentKind.Issue, new(), ct, patient.Id)).Items);
            Assert.Equal(patient.FullName, row.PatientName);
            Assert.Equal(1700m, row.Lines.Sum(l => l.Quantity * l.UnitCost));
            Assert.Null(row.ImageDataUrl);
            Assert.Equal(image, (await service.GetAsync(clinic, row.Id, ct))!.ImageDataUrl);
            Assert.Empty((await service.ListAsync(clinic, StockDocumentKind.Issue, new(), ct, Guid.NewGuid())).Items);
            Assert.Contains((await service.ListAsync(clinic, StockDocumentKind.Issue, new(), ct)).Items, d => d.Id == row.Id);
            Assert.Equal(2, (await batches.GetByIdAsync(lot.BatchId, ct))!.QuantityOnHand);
            Assert.Equal(new StockBalance(item.Id, 16, 6, 1, 9), Assert.Single(await docs.BalancesAsync(clinic, null, null, ct)));

            Assert.Empty((await service.PatientMedicineIssuesAsync(clinic, patient.Id, ct))!);
            var medicine = InventoryItem.Create(clinic, "M1", "Sample", "Demo", "Unit", 0, null, clock.UtcNow).Value!;
            medicine.SetMedicineDetails(new("Demo", null, null));
            await items.AddAsync(medicine, ct);
            var supply = request with { RequestId = Guid.NewGuid(), ExternalReference = "M",
                Lines = [new(medicine.Id, "A", today.AddDays(7), 2, 10), new(medicine.Id, "B", today.AddDays(14), 5, 20)] };
            Assert.True((await service.PostReceiptAsync(clinic, actor, supply, ct)).IsSuccess);
            var manual = new StockIssueRequest(Guid.NewGuid(), StockIssuePurpose.Procedure, "Xuất sử dụng",
                [new(medicine.Id, 4, null), new(item.Id, 1, null)], today, "XK-M", patient.Id);
            var mixed = await service.PostIssueAsync(clinic, actor, manual, ct);
            Assert.True(mixed.IsSuccess, mixed.Error?.Message);
            Assert.True((await service.PostIssueAsync(clinic, actor, manual, ct)).IsSuccess);
            Assert.Equal(2, mixed.Value!.Lines.Count(l => l.IsMedicine == true));
            Assert.Single(mixed.Value.Lines, l => l.IsMedicine == false);
            async Task VerifyMedicationHistory()
            {
                var entry = Assert.Single((await service.PatientMedicineIssuesAsync(clinic, patient.Id, ct))!);
                Assert.Equal(manual.RequestId, entry.Id);
                Assert.Equal("XK-M", entry.Reference);
                Assert.Equal(today, entry.Date);
                Assert.Equal(new IssuedMedicine(medicine.Id, "Sample", "Unit", 4), Assert.Single(entry.Lines));
                Assert.Equal(3, (await batches.ListByItemAsync(clinic, medicine.Id, ct)).Sum(b => b.QuantityOnHand));
            }
            await VerifyMedicationHistory();
            // A pre-upgrade document has no item type snapshot.
            await db.StockDocuments.UpdateOneAsync(d => d.Id == manual.RequestId,
                Builders<StockPostingDocument>.Update.Unset("lines.$[].isMedicine"), cancellationToken: ct);
            await VerifyMedicationHistory();
            var other = new Patient(Guid.NewGuid(), "Other", PatientSource.Staff, PatientVerificationStatus.Verified, "BN-2");
            other.AddClinic(clinic, other.PatientCode, null, clock.UtcNow);
            await patients.AddAsync(other, ct);
            Assert.Empty((await service.PatientMedicineIssuesAsync(clinic, other.Id, ct))!);
            Assert.Null(await service.PatientMedicineIssuesAsync(Guid.NewGuid(), patient.Id, ct));
            var available = Assert.Single(await service.MaterialLotsAsync(clinic, ct, medicines: true));
            Assert.Equal(medicine.Id, available.ItemId);
            var sale = new StockIssueRequest(Guid.NewGuid(), StockIssuePurpose.Procedure, "Bán trực tiếp",
                [new(medicine.Id, 2, available.BatchId)], today, available.BatchNumber, patient.Id);
            Assert.True((await service.PostIssueAsync(clinic, actor, sale, ct)).IsSuccess);
            Assert.True((await service.PostIssueAsync(clinic, actor, sale, ct)).IsSuccess);
            Assert.Equal(1, (await batches.GetByIdAsync(available.BatchId, ct))!.QuantityOnHand);

            var lotIssue = new StockIssueRequest(Guid.NewGuid(), StockIssuePurpose.Procedure, "Xuất theo lô",
                [new(item.Id, 1, first.BatchId)], today, "XK-LOT");
            var lotResult = await service.PostIssueAsync(clinic, actor, lotIssue, ct);
            Assert.True(lotResult.IsSuccess, lotResult.Error?.Message);
            Assert.Null(lotResult.Value!.PatientId);
            Assert.Equal("XK-LOT", lotResult.Value.ExternalReference);
            Assert.Equal(first.BatchId, Assert.Single(lotResult.Value.Lines).BatchId);
        }
        finally
        {
            await db.Client.DropDatabaseAsync(name);
        }
    }
}
