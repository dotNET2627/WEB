using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Patients;
using DentalManagement.Application.Reports.DoctorRevenue;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Doctors;
using DentalManagement.Domain.Identity;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Repositories;
using Microsoft.Extensions.Options;
using MongoDB.Bson;
using MongoDB.Driver;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class DoctorRevenueRepositoryTests
{
    private sealed class LocalMongoFactAttribute : FactAttribute
    {
        public LocalMongoFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("FINANCE_TEST_MONGO")))
                Skip = "Set FINANCE_TEST_MONGO to a MongoDB connection string to run MongoDB integration tests.";
        }
    }

    private sealed class FixedClock(DateTimeOffset utcNow) : IClock
    {
        public DateTimeOffset UtcNow { get; } = utcNow;
    }

    [LocalMongoFact]
    public async Task DoctorRevenue_SupportsLegacyInvoicesWithoutDoctorId_QueriesCompletedSteps_AndIsolatesClinic()
    {
        MongoSerializationConfiguration.Configure();
        var db = new MongoDatabaseContext(Options.Create(new MongoDbOptions
        {
            ConnectionString = Environment.GetEnvironmentVariable("FINANCE_TEST_MONGO")!,
            DatabaseName = Environment.GetEnvironmentVariable("FINANCE_TEST_DB") ?? "dental_finance_test"
        }));

        var ct = CancellationToken.None;
        var sessions = new MongoSessionAccessor();
        var invoiceRepo = new MongoInvoiceRepository(db, sessions);
        var stepRepo = new MongoTreatmentStepRepository(db, sessions);
        var planRepo = new MongoTreatmentPlanRepository(db, sessions);
        var doctorRepo = new MongoDoctorRepository(db, sessions);
        var userRepo = new MongoUserRepository(db, sessions);

        var clinicA = Guid.NewGuid();
        var clinicB = Guid.NewGuid();
        var userId = Guid.NewGuid();
        var doctorId = Guid.NewGuid();
        var otherDoctorId = Guid.NewGuid();
        var planId = Guid.NewGuid();
        var legacyInvoiceId = Guid.NewGuid();

        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        var today = new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.FromHours(7));

        try
        {
            var user = new User(userId, $"dr-{userId:N}@test.local", "BS Mongo", "hash", clinicA);
            await userRepo.AddAsync(user, ct);
            var doctor = new Doctor(doctorId, userId, $"LIC-{doctorId:N}"[..12], clinicA, 5, "Tổng quát");
            await doctorRepo.AddAsync(doctor, ct);
            var otherDoctor = new Doctor(otherDoctorId, Guid.NewGuid(), $"LIC-{otherDoctorId:N}"[..12], clinicB, 4, "Khác");
            await doctorRepo.AddAsync(otherDoctor, ct);

            var plan = new TreatmentPlan(planId, Guid.NewGuid(), clinicA, "Plan A", 0, today, doctorId: doctorId);
            await planRepo.AddAsync(plan, ct);

            var completedStep = TreatmentStep.Rehydrate(
                Guid.NewGuid(), planId, clinicA, "Trám", null, doctorId, null, 700_000m, 1,
                TreatmentStepStatus.Completed, today, today, null, today, today);
            await stepRepo.AddAsync(completedStep, ct);

            // Insert a legacy raw BSON invoice document WITHOUT DoctorId on lines (backward compatibility test)
            var rawInvoices = db.Database.GetCollection<BsonDocument>("invoices");
            await rawInvoices.InsertOneAsync(new BsonDocument
            {
                { "_id", new BsonBinaryData(legacyInvoiceId, GuidRepresentation.Standard) },
                { "patientId", new BsonBinaryData(Guid.NewGuid(), GuidRepresentation.Standard) },
                { "clinicId", new BsonBinaryData(clinicA, GuidRepresentation.Standard) },
                { "invoiceNumber", $"LEG-{legacyInvoiceId:N}"[..12] },
                { "status", "Paid" },
                { "discountAmount", BsonDecimal128.Create(0m) },
                { "discountPercent", BsonDecimal128.Create(0m) },
                { "issuedAt", new BsonDocument { { "DateTime", today.UtcDateTime }, { "Ticks", today.UtcTicks }, { "Offset", 0 } } },
                { "createdAt", new BsonDocument { { "DateTime", today.UtcDateTime }, { "Ticks", today.UtcTicks }, { "Offset", 0 } } },
                { "updatedAt", new BsonDocument { { "DateTime", today.UtcDateTime }, { "Ticks", today.UtcTicks }, { "Offset", 0 } } },
                {
                    "lines", new BsonArray
                    {
                        new BsonDocument
                        {
                            { "Description", "Legacy Line" },
                            { "Quantity", 1 },
                            { "UnitPrice", BsonDecimal128.Create(300_000m) }
                        }
                    }
                },
                {
                    "payments", new BsonArray
                    {
                        new BsonDocument
                        {
                            { "_id", new BsonBinaryData(Guid.NewGuid(), GuidRepresentation.Standard) },
                            { "Amount", BsonDecimal128.Create(300_000m) },
                            { "Method", "Cash" },
                            { "PaidAt", new BsonDocument { { "DateTime", today.UtcDateTime }, { "Ticks", today.UtcTicks }, { "Offset", 0 } } }
                        }
                    }
                }
            }, cancellationToken: ct);

            // Clinic B invoice (must be isolated)
            var invB = Invoice.Rehydrate(
                Guid.NewGuid(), Guid.NewGuid(), clinicB, $"B-{Guid.NewGuid():N}"[..12], null,
                InvoiceStatus.Paid, 0, 0, null, today, today, today,
                [new InvoiceLine("B", 1, 8_000_000m, DoctorId: otherDoctorId)],
                [new Payment(8_000_000m, "Cash", today, Id: Guid.NewGuid())]);
            await invoiceRepo.AddAsync(invB, ct);

            var handler = new GetDoctorRevenueHandler(
                invoiceRepo, stepRepo, planRepo, doctorRepo, new PatientDoctorDirectory(doctorRepo, userRepo), new FixedClock(utcNow), new DoctorRevenueValidator());
            var result = await handler.Handle(new GetDoctorRevenueQuery(clinicA, Preset: "today"), ct);

            Assert.True(result.IsSuccess);
            var dto = result.Value!;
            Assert.Single(dto.Doctors);
            Assert.Equal("BS Mongo", dto.Doctors[0].DoctorName);
            Assert.Equal(1, dto.Doctors[0].TreatmentCount);
            Assert.Equal(700_000m, dto.Doctors[0].CompletedTreatmentValue);
            Assert.Equal(300_000m, dto.Summary.UnattributedInvoiced);
            Assert.Equal(300_000m, dto.Summary.UnattributedCollected);
            Assert.DoesNotContain(dto.Doctors, d => d.DoctorId == otherDoctorId);
        }
        finally
        {
            await db.Invoices.DeleteManyAsync(i => i.ClinicId == clinicA || i.ClinicId == clinicB, ct);
            await db.TreatmentSteps.DeleteManyAsync(s => s.ClinicId == clinicA || s.ClinicId == clinicB, ct);
            await db.TreatmentPlans.DeleteManyAsync(p => p.ClinicId == clinicA || p.ClinicId == clinicB, ct);
            await db.Doctors.DeleteManyAsync(d => d.Id == doctorId || d.Id == otherDoctorId, ct);
            await db.Users.DeleteManyAsync(u => u.Id == userId, ct);
        }
    }
}
