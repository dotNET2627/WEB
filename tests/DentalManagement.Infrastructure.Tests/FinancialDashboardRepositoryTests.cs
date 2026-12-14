using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Reports.FinancialDashboard;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Financial;
using DentalManagement.Domain.Patients;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Repositories;
using DentalManagement.Infrastructure.Transactions;
using Microsoft.Extensions.Options;
using MongoDB.Driver;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class FinancialDashboardRepositoryTests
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
    public async Task GetForFinancialReportAsync_And_DashboardHandler_VerifyLedgerAndClinicIsolation()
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
        var expenseRepo = new MongoExpenseRepository(db, sessions);
        var txRunner = new MongoTransactionRunner(db, sessions);
        var portalAccess = new MongoPatientPortalAccessRepository(db, sessions);
        var patientRepo = new MongoPatientRepository(db, sessions, txRunner, portalAccess);

        var clinicA = Guid.NewGuid();
        var clinicB = Guid.NewGuid();
        var patientId = Guid.NewGuid();
        var actorId = Guid.NewGuid();

        // 2026-12-14 10:00 +07:00 => 2026-12-14 03:00 UTC
        var utcNow = new DateTimeOffset(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);
        var today = new DateTimeOffset(2026, 12, 14, 10, 0, 0, TimeSpan.FromHours(7));
        var prevDay = new DateTimeOffset(2026, 12, 13, 10, 0, 0, TimeSpan.FromHours(7));
        var oldDay = new DateTimeOffset(2026, 11, 10, 10, 0, 0, TimeSpan.FromHours(7));

        try
        {
            var patient = new Patient(patientId, "Bệnh nhân Mongo Test", PatientSource.Staff, PatientVerificationStatus.Verified, $"BN-{clinicA:N}"[..12]);
            patient.AddClinic(clinicA, null, null, today);
            await patientRepo.AddAsync(patient, ct);

            // 1. Valid invoice issued today: 1,000,000; paid 600,000 today; outstanding 400,000
            var invToday = Invoice.Rehydrate(
                Guid.NewGuid(), patientId, clinicA, $"HD-{Guid.NewGuid():N}"[..12], null,
                InvoiceStatus.Unpaid, 0, 0, null, today, today, today,
                [new InvoiceLine("Trám răng", 1, 1_000_000m)],
                []);
            invToday.RegisterPayment(new Payment(600_000m, "Cash", today));
            await invoiceRepo.AddAsync(invToday, ct);

            // 2. Cancelled invoice with historical payment on prevDay (300k) and refund after cancellation today (-100k)
            var pCancelledId = Guid.NewGuid();
            var invCancelled = Invoice.Rehydrate(
                Guid.NewGuid(), patientId, clinicA, $"HD-{Guid.NewGuid():N}"[..12], null,
                InvoiceStatus.PartiallyPaid, 0, 0, null, prevDay, prevDay, prevDay,
                [new InvoiceLine("Nhổ răng", 1, 800_000m)],
                [new Payment(300_000m, "Cash", prevDay, Id: pCancelledId)]);
            Assert.True(invCancelled.Cancel().IsSuccess);
            Assert.True(invCancelled.RecordRefund(Guid.NewGuid(), pCancelledId, 100_000m, "Hoàn tiền sau hủy", null, actorId, today).IsSuccess);
            await invoiceRepo.AddAsync(invCancelled, ct);

            // 3. Old unpaid invoice (issued last month, 500,000 debt snapshot)
            var invOldDebt = Invoice.Rehydrate(
                Guid.NewGuid(), patientId, clinicA, $"HD-{Guid.NewGuid():N}"[..12], null,
                InvoiceStatus.Unpaid, 0, 0, null, oldDay, oldDay, oldDay,
                [new InvoiceLine("Cạo vôi", 1, 500_000m)],
                []);
            await invoiceRepo.AddAsync(invOldDebt, ct);

            // 4. Other clinic invoice (must be isolated)
            var invClinicB = new Invoice(Guid.NewGuid(), Guid.NewGuid(), clinicB, $"HD-{Guid.NewGuid():N}"[..12]);
            invClinicB.AddLine(new InvoiceLine("Implant", 1, 10_000_000m));
            invClinicB.RegisterPayment(new Payment(10_000_000m, "Cash", today));
            await invoiceRepo.AddAsync(invClinicB, ct);

            // 5. Expenses (Active today 150k, Cancelled today 900k, Active prevDay 100k, ClinicB today 5M)
            var expActive = new Expense(Guid.NewGuid(), clinicA, ExpenseCategory.Supplies, 150_000m, today, "Vật tư");
            var expCancelled = new Expense(Guid.NewGuid(), clinicA, ExpenseCategory.Rent, 900_000m, today, "Đã hủy");
            expCancelled.Cancel();
            var expPrev = new Expense(Guid.NewGuid(), clinicA, ExpenseCategory.Utilities, 100_000m, prevDay, "Điện");
            var expClinicB = new Expense(Guid.NewGuid(), clinicB, ExpenseCategory.Salaries, 5_000_000m, today, "Clinic B");

            await expenseRepo.AddAsync(expActive, ct);
            await expenseRepo.AddAsync(expCancelled, ct);
            await expenseRepo.AddAsync(expPrev, ct);
            await expenseRepo.AddAsync(expClinicB, ct);

            // Verify repository retrieval directly for [prevDayStart, todayEnd]
            var prevStart = new DateTimeOffset(2026, 12, 13, 0, 0, 0, TimeSpan.FromHours(7)).ToUniversalTime();
            var todayEnd = new DateTimeOffset(2026, 12, 15, 0, 0, 0, TimeSpan.FromHours(7)).ToUniversalTime().AddTicks(-1);
            var repoInvoices = await invoiceRepo.GetForFinancialReportAsync(clinicA, prevStart, todayEnd, ct);

            Assert.Equal(3, repoInvoices.Count);
            Assert.DoesNotContain(repoInvoices, i => i.ClinicId == clinicB);
            Assert.Contains(repoInvoices, i => i.Id == invToday.Id);
            Assert.Contains(repoInvoices, i => i.Id == invCancelled.Id && i.Payments.Count == 2);
            Assert.Contains(repoInvoices, i => i.Id == invOldDebt.Id);

            // Verify end-to-end handler with real Mongo repositories
            var handler = new GetFinancialDashboardHandler(
                invoiceRepo,
                expenseRepo,
                patientRepo,
                new FixedClock(utcNow),
                new FinancialDashboardValidator());

            var result = await handler.Handle(new GetFinancialDashboardQuery(clinicA, Preset: "today"), ct);
            Assert.True(result.IsSuccess);

            var dto = result.Value!;
            // Manual calculations:
            // InvoicedRevenue (non-cancelled today): 1,000,000
            // CollectedRevenue (today): +600,000 (invToday) - 100,000 (invCancelled refund) = 500,000
            // Prev CollectedRevenue (prevDay): +300,000 (invCancelled payment) => +66.7%
            // TotalExpenses (active today): 150,000; Prev Expenses: 100,000 => +50.0%
            // NetCashFlow: 500,000 - 150,000 = 350,000; Prev Net: 300,000 - 100,000 = 200,000 => +75.0%
            // OutstandingDebt: 400,000 (invToday) + 500,000 (invOldDebt) = 900,000 (invCancelled excluded)
            Assert.Equal(1_000_000m, dto.InvoicedRevenue);
            Assert.Equal(500_000m, dto.CollectedRevenue);
            Assert.Equal(150_000m, dto.TotalExpenses);
            Assert.Equal(350_000m, dto.NetCashFlow);
            Assert.Equal(900_000m, dto.OutstandingDebt);
            Assert.Equal(1, dto.InvoicesCount);
            Assert.Equal(2, dto.TotalTransactionsCount);
            Assert.Equal(1, dto.ActiveExpensesCount);
            Assert.Equal(66.7m, dto.CollectedRevenueChangePercent);
            Assert.Equal(50.0m, dto.TotalExpensesChangePercent);
            Assert.Equal(75.0m, dto.NetCashFlowChangePercent);
        }
        finally
        {
            await db.Invoices.DeleteManyAsync(i => i.ClinicId == clinicA || i.ClinicId == clinicB, ct);
            await db.Expenses.DeleteManyAsync(e => e.ClinicId == clinicA || e.ClinicId == clinicB, ct);
            await db.Patients.DeleteManyAsync(p => p.Id == patientId, ct);
        }
    }
}
