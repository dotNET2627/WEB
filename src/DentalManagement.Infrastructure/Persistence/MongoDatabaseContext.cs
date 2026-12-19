using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Bson;
using MongoDB.Driver;
using Microsoft.Extensions.Options;

namespace DentalManagement.Infrastructure.Persistence;

/// <summary>
/// Infrastructure-only gateway to MongoDB collections. Domain entities never use this type.
/// </summary>
public sealed class MongoDatabaseContext
{
    public MongoDatabaseContext(IOptions<MongoDbOptions> options)
    {
        var value = options.Value;

        if (string.IsNullOrWhiteSpace(value.ConnectionString))
        {
            throw new InvalidOperationException("MongoDb:ConnectionString must be configured.");
        }

        Client = new MongoClient(MongoClientSettings.FromConnectionString(value.ConnectionString));
        Database = Client.GetDatabase(value.DatabaseName);
    }

    public IMongoClient Client { get; }
    public IMongoDatabase Database { get; }

    public async Task<bool> HasWritableReplicaSetAsync(CancellationToken cancellationToken)
    {
        var hello = await Database.RunCommandAsync<BsonDocument>(
            new BsonDocument("hello", 1), cancellationToken: cancellationToken);
        return hello.GetValue("isWritablePrimary", false).ToBoolean() && hello.Contains("setName");
    }

    public IMongoCollection<ClinicDocument> Clinics => Database.GetCollection<ClinicDocument>(CollectionNames.Clinics);
    public IMongoCollection<DoctorDocument> Doctors => Database.GetCollection<DoctorDocument>(CollectionNames.Doctors);
    public IMongoCollection<PatientDocument> Patients => Database.GetCollection<PatientDocument>(CollectionNames.Patients);
    public IMongoCollection<PatientAccountDocument> PatientAccounts =>
        Database.GetCollection<PatientAccountDocument>(CollectionNames.PatientAccounts);
    public IMongoCollection<PatientPortalAccessDocument> PatientPortalAccess =>
        Database.GetCollection<PatientPortalAccessDocument>(CollectionNames.PatientPortalAccess);
    public IMongoCollection<PatientAccountLinkDocument> PatientAccountLinks =>
        Database.GetCollection<PatientAccountLinkDocument>(CollectionNames.PatientAccountLinks);
    public IMongoCollection<PatientPortalGoogleChallengeDocument> PatientPortalGoogleChallenges =>
        Database.GetCollection<PatientPortalGoogleChallengeDocument>(CollectionNames.PatientPortalGoogleChallenges);
    public IMongoCollection<PatientOtpChallengeDocument> PatientOtpChallenges =>
        Database.GetCollection<PatientOtpChallengeDocument>(CollectionNames.PatientOtpChallenges);
    public IMongoCollection<ExpenseDocument> Expenses => Database.GetCollection<ExpenseDocument>(CollectionNames.Expenses);
    public IMongoCollection<StaffSalaryHistoryDocument> StaffSalaryHistory =>
        Database.GetCollection<StaffSalaryHistoryDocument>(CollectionNames.StaffSalaryHistory);
    public IMongoCollection<StaffBonusDocument> StaffBonuses =>
        Database.GetCollection<StaffBonusDocument>(CollectionNames.StaffBonuses);
    public IMongoCollection<PayrollPeriodDocument> PayrollPeriods =>
        Database.GetCollection<PayrollPeriodDocument>(CollectionNames.PayrollPeriods);
    public IMongoCollection<PayrollItemDocument> PayrollItems =>
        Database.GetCollection<PayrollItemDocument>(CollectionNames.PayrollItems);

    public IMongoCollection<MedicalImageDocument> MedicalImages => Database.GetCollection<MedicalImageDocument>(CollectionNames.MedicalImages);
    public IMongoCollection<AppointmentDocument> Appointments => Database.GetCollection<AppointmentDocument>(CollectionNames.Appointments);
    public IMongoCollection<TreatmentPlanDocument> TreatmentPlans => Database.GetCollection<TreatmentPlanDocument>(CollectionNames.TreatmentPlans);
    public IMongoCollection<TreatmentStepDocument> TreatmentSteps => Database.GetCollection<TreatmentStepDocument>(CollectionNames.TreatmentSteps);
    public IMongoCollection<PrescriptionDocument> Prescriptions => Database.GetCollection<PrescriptionDocument>(CollectionNames.Prescriptions);
    public IMongoCollection<AuditDocument> AuditLogs => Database.GetCollection<AuditDocument>(CollectionNames.AuditLogs);
    public IMongoCollection<InvoiceDocument> Invoices => Database.GetCollection<InvoiceDocument>(CollectionNames.Invoices);
    public IMongoCollection<BankTransferReceiptDocument> BankTransferReceipts =>
        Database.GetCollection<BankTransferReceiptDocument>(CollectionNames.BankTransferReceipts);
    public IMongoCollection<InventoryItemDocument> InventoryItems => Database.GetCollection<InventoryItemDocument>(CollectionNames.InventoryItems);
    public IMongoCollection<InsuranceClaimDocument> InsuranceClaims => Database.GetCollection<InsuranceClaimDocument>(CollectionNames.InsuranceClaims);
    public IMongoCollection<CashierShiftDocument> CashierShifts => Database.GetCollection<CashierShiftDocument>(CollectionNames.CashierShifts);
    public IMongoCollection<InventoryBatchDocument> InventoryBatches => Database.GetCollection<InventoryBatchDocument>(CollectionNames.InventoryBatches);
    public IMongoCollection<InventoryTransactionDocument> InventoryTransactions => Database.GetCollection<InventoryTransactionDocument>(CollectionNames.InventoryTransactions);
    public IMongoCollection<StockPostingDocument> StockDocuments => Database.GetCollection<StockPostingDocument>(CollectionNames.StockDocuments);
    public IMongoCollection<SupplierDocument> Suppliers => Database.GetCollection<SupplierDocument>(CollectionNames.Suppliers);
    public IMongoCollection<UserDocument> Users => Database.GetCollection<UserDocument>(CollectionNames.Users);
    public IMongoCollection<RoleDocument> Roles => Database.GetCollection<RoleDocument>(CollectionNames.Roles);
    public IMongoCollection<RefreshTokenDocument> RefreshTokens => Database.GetCollection<RefreshTokenDocument>(CollectionNames.RefreshTokens);
    public IMongoCollection<ServiceDocument> Services => Database.GetCollection<ServiceDocument>(CollectionNames.Services);
    public IMongoCollection<ServiceCategoryDocument> ServiceCategories => Database.GetCollection<ServiceCategoryDocument>(CollectionNames.ServiceCategories);
    public IMongoCollection<DiscountPromoDocument> DiscountPromos => Database.GetCollection<DiscountPromoDocument>(CollectionNames.DiscountPromos);
    public IMongoCollection<PromotionRedemptionDocument> PromotionRedemptions => Database.GetCollection<PromotionRedemptionDocument>(CollectionNames.PromotionRedemptions);

    public IMongoCollection<TDocument> GetCollection<TDocument>(string collectionName) =>
        Database.GetCollection<TDocument>(collectionName);
}
