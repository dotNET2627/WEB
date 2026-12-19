using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Administration;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Repositories;
using DentalManagement.Infrastructure.Services;
using DentalManagement.Infrastructure.Transactions;
using Microsoft.Extensions.Options;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public sealed class EmployeeDirectoryTests
{
    private sealed class MongoFactAttribute : FactAttribute
    {
        public MongoFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("EMPLOYEE_TEST_MONGO")))
                Skip = "Set EMPLOYEE_TEST_MONGO to a local replica set.";
        }
    }

    private sealed class Manager : ICurrentUser
    {
        public Guid? UserId { get; } = Guid.NewGuid();
        public Guid? ClinicId { get; } = Guid.NewGuid();
        public string? Email => null;
        public bool IsAuthenticated => true;
        public IReadOnlyList<string> Roles => [];
        public IReadOnlyList<string> Permissions => ["settings.manage"];
        public bool HasPermission(string permission) => Permissions.Contains(permission);
    }

    [MongoFact]
    public async Task ProfilesAreSearchableAndEditableOnlyWithinTheirClinic()
    {
        MongoSerializationConfiguration.Configure();
        var name = $"dental_employee_test_{Guid.NewGuid():N}";
        var db = new MongoDatabaseContext(Options.Create(new MongoDbOptions
        {
            DatabaseName = name,
            ConnectionString = Environment.GetEnvironmentVariable("EMPLOYEE_TEST_MONGO")!
        }));
        var session = new MongoSessionAccessor();
        var audits = new MongoAuditRepository(db, session);
        var manager = new Manager();
        EmployeeDirectory Open(Manager actor) => new(new MongoEmployeeRepository(db, session),
            actor, new SystemClock(), new MongoTransactionRunner(db, session), audits);
        var directory = Open(manager);
        var ct = CancellationToken.None;
        var input = new SaveEmployee(" Nguyễn An ", "Bảo vệ", "0900 123 456", null,
            new DateOnly(2026, 1, 1), "Ca sáng", true);
        try
        {
            Assert.True((await directory.SaveAsync(null, input with { Position = " " }, null, ct)).IsFailure);
            Assert.True((await directory.SaveAsync(null, input with { Phone = "abc" }, null, ct)).IsFailure);
            Assert.True((await directory.SaveAsync(null, input, null, ct)).IsSuccess);
            var row = Assert.Single((await directory.ListAsync(new(), "bảo vệ", true, ct)).Items);
            Assert.Equal("Nguyễn An", row.FullName);
            Assert.Equal("0900123456", row.Phone);
            Assert.Equal(input.StartDate, row.StartDate);
            Assert.Empty((await directory.ListAsync(new(), ".*", null, ct)).Items);
            var other = Open(new Manager());
            Assert.Empty((await other.ListAsync(new(), null, null, ct)).Items);
            var change = input with { IsActive = false, Position = "Lao công" };
            Assert.Equal("employee.not_found", (await other.SaveAsync(row.Id, change, null, ct)).Error?.Code);
            Assert.True((await directory.SaveAsync(row.Id, change, null, ct)).IsSuccess);
            Assert.Empty((await directory.ListAsync(new(), null, true, ct)).Items);
            var updated = Assert.Single((await directory.ListAsync(new(), "0900 123", false, ct)).Items);
            Assert.Equal("Lao công", updated.Position);
            Assert.Equal(row.Id, updated.Id);
            var logs = await audits.ListAsync(new(), null, null, null, null, ct, manager.ClinicId);
            Assert.Equal(2, logs.TotalCount);
            Assert.Contains(logs.Items, e => e.Operation == "employee.update" && e.EntityName == "Nguyễn An · Lao công");
        }
        finally
        {
            await db.Client.DropDatabaseAsync(name);
        }
    }
}
