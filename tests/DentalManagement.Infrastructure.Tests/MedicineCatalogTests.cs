using DentalManagement.Application.Prescriptions;
using DentalManagement.Domain.Inventory;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Repositories;
using DentalManagement.Infrastructure.Services;
using Microsoft.Extensions.Options;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class MedicineCatalogTests
{
    private sealed class LocalMongoFactAttribute : FactAttribute
    {
        public LocalMongoFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("FINANCE_TEST_MONGO")))
                Skip = "Set FINANCE_TEST_MONGO to a local replica set connection string.";
        }
    }

    [LocalMongoFact]
    public async Task MedicineCatalogIsClinicScopedAndSharesStockWithPrescribing()
    {
        MongoSerializationConfiguration.Configure();
        var db = new MongoDatabaseContext(Options.Create(new MongoDbOptions
        {
            ConnectionString = Environment.GetEnvironmentVariable("FINANCE_TEST_MONGO")!,
            DatabaseName = Environment.GetEnvironmentVariable("FINANCE_TEST_DB") ?? "dental_finance_test"
        }));
        using var session = await db.Client.StartSessionAsync();
        session.StartTransaction();
        var sessions = new MongoSessionAccessor { Current = session };
        try
        {
            var stock = new MongoInventoryItemRepository(db, sessions);
            var service = new PrescriptionService(null!, null!, null!, null!, null!, stock, null!, new SystemClock(), null!,
                new MongoTreatmentProgressRepository(db, sessions));
            var clinic = Guid.NewGuid();
            var other = Guid.NewGuid();
            var ct = CancellationToken.None;
            var supply = InventoryItem.Create(clinic, "T", "Supply", "Other", "Box", 0, null, DateTimeOffset.UtcNow).Value!;
            await stock.AddAsync(supply, ct);
            var input = new SaveMedicineRequest("Demo", "Nhóm mẫu", "Viên", "Uống", "Test", "<b>Mẫu</b>");
            Assert.True((await service.SaveMedicineAsync(clinic, null, input with { Route = " " }, ct)).IsFailure);
            var created = (await service.SaveMedicineAsync(clinic, null, input, ct)).Value!;
            var row = Assert.Single(await service.ListMedicinesAsync(clinic, ct));
            Assert.Equal(created.Id, row.Id);
            Assert.Equal(input.DescriptionHtml, row.DescriptionHtml);
            Assert.Equal(input.Instructions, row.Instructions);
            Assert.Equal(input.Route, row.Route);
            Assert.Equal(row.Id, Assert.Single(await service.ListCatalogAsync(clinic, "Demo", ct)).Id);
            Assert.Empty(await service.ListMedicinesAsync(other, ct));
            Assert.True((await service.SaveMedicineAsync(other, row.Id, input, ct)).IsFailure);
            Assert.True((await service.SaveMedicineAsync(clinic, supply.Id, input, ct)).IsFailure);
            Assert.True((await service.SaveMedicineAsync(clinic, row.Id, input with { Name = "Updated" }, ct)).IsSuccess);
            Assert.Equal("Updated", Assert.Single(await service.ListMedicinesAsync(clinic, ct)).Name);
        }
        finally
        {
            await session.AbortTransactionAsync();
            sessions.Current = null;
        }
    }
}
