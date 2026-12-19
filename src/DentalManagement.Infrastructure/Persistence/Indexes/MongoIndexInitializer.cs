using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Patients;
using DentalManagement.Infrastructure.Persistence.Repositories;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Indexes;

public sealed class MongoIndexInitializer
{
    private readonly MongoDatabaseContext _context;

    public MongoIndexInitializer(MongoDatabaseContext context)
    {
        _context = context;
    }

    public async Task InitializeAsync(CancellationToken cancellationToken)
    {
        // Unique index toàn cục được tạo trong GlobalPatientBackfill sau khi backfill.
        await _context.Patients.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<PatientDocument>(
                    Builders<PatientDocument>.IndexKeys.Ascending("clinics.clinicId"),
                    new CreateIndexOptions { Name = "ix_patients_clinics_clinic" }),
                new CreateIndexModel<PatientDocument>(
                    Builders<PatientDocument>.IndexKeys
                        .Ascending(document => document.PhoneNormalized)
                        .Ascending(document => document.DateOfBirth),
                    new CreateIndexOptions { Name = "ix_patients_phone_dob" })
            ],
            cancellationToken: cancellationToken);

        await _context.Database.GetCollection<TreatmentProgressEntry>(MongoTreatmentProgressRepository.Collection)
            .Indexes.CreateOneAsync(new CreateIndexModel<TreatmentProgressEntry>(
                Builders<TreatmentProgressEntry>.IndexKeys.Ascending(x => x.ClinicId).Ascending(x => x.PatientId)
                    .Descending(x => x.Date).Descending(x => x.CreatedAt),
                new CreateIndexOptions { Name = "ix_progress_clinic_patient_date" }), cancellationToken: cancellationToken);

        await _context.Database.GetCollection<TreatmentProgressEntry>(MongoTreatmentProgressRepository.Collection)
            .Indexes.CreateOneAsync(new CreateIndexModel<TreatmentProgressEntry>(
                Builders<TreatmentProgressEntry>.IndexKeys.Ascending(x => x.ClinicId).Descending(x => x.Date)
                    .Descending(x => x.CreatedAt).Descending(x => x.Id),
                new CreateIndexOptions { Name = "ix_progress_clinic_work" }), cancellationToken: cancellationToken);

        await _context.MedicalImages.Indexes.CreateOneAsync(
            new CreateIndexModel<MedicalImageDocument>(
                Builders<MedicalImageDocument>.IndexKeys
                    .Ascending(document => document.ClinicId)
                    .Ascending(document => document.PatientId)
                    .Descending(document => document.CreatedAt),
                new CreateIndexOptions { Name = "ix_medical_images_clinic_patient_created" }),
            cancellationToken: cancellationToken);

        await _context.Appointments.Indexes.CreateOneAsync(
            new CreateIndexModel<AppointmentDocument>(
                Builders<AppointmentDocument>.IndexKeys.Ascending(document => document.ClinicId).Ascending(document => document.DoctorId).Ascending(document => document.StartsAt),
                new CreateIndexOptions { Name = "ix_appointments_clinic_doctor_starts_at" }),
            cancellationToken: cancellationToken);

        await _context.Appointments.Indexes.CreateOneAsync(
            new CreateIndexModel<AppointmentDocument>(
                Builders<AppointmentDocument>.IndexKeys.Ascending(x => x.ClinicId).Ascending(x => x.PatientId)
                    .Descending(x => x.StartsAt).Descending(x => x.Id),
                new CreateIndexOptions { Name = "ix_appointments_clinic_patient_history" }),
            cancellationToken: cancellationToken);

        await _context.Prescriptions.Indexes.CreateOneAsync(
            new CreateIndexModel<PrescriptionDocument>(
                Builders<PrescriptionDocument>.IndexKeys.Ascending(doc => doc.ClinicId)
                    .Ascending(doc => doc.PatientId).Descending(doc => doc.CreatedAt).Descending(doc => doc.Id),
                new CreateIndexOptions { Name = "ix_prescriptions_clinic_patient_created" }),
            cancellationToken: cancellationToken);

        await _context.AuditLogs.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<AuditDocument>(Builders<AuditDocument>.IndexKeys
                    .Descending(doc => doc.CreatedAt).Descending(doc => doc.Id), new CreateIndexOptions { Name = "ix_audit_created" }),
                new CreateIndexModel<AuditDocument>(Builders<AuditDocument>.IndexKeys
                    .Ascending(doc => doc.ActorId).Descending(doc => doc.CreatedAt).Descending(doc => doc.Id),
                    new CreateIndexOptions { Name = "ix_audit_actor_created" }),
                new CreateIndexModel<AuditDocument>(Builders<AuditDocument>.IndexKeys
                    .Ascending(doc => doc.Operation).Descending(doc => doc.CreatedAt).Descending(doc => doc.Id),
                    new CreateIndexOptions { Name = "ix_audit_operation_created" })
            ], cancellationToken: cancellationToken);

        await _context.BankTransferReceipts.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<BankTransferReceiptDocument>(Builders<BankTransferReceiptDocument>.IndexKeys
                    .Ascending(doc => doc.ClinicId).Descending(doc => doc.UpdatedAt).Descending(doc => doc.Id),
                    new CreateIndexOptions { Name = "ix_bank_transfer_clinic_updated" }),
                new CreateIndexModel<BankTransferReceiptDocument>(Builders<BankTransferReceiptDocument>.IndexKeys
                    .Ascending(doc => doc.ClinicId).Ascending(doc => doc.Status).Descending(doc => doc.UpdatedAt).Descending(doc => doc.Id),
                    new CreateIndexOptions { Name = "ix_bank_transfer_status_updated" }),
                new CreateIndexModel<BankTransferReceiptDocument>(Builders<BankTransferReceiptDocument>.IndexKeys
                    .Ascending(doc => doc.InvoiceId).Ascending(doc => doc.Status),
                    new CreateIndexOptions { Name = "ix_bank_transfer_invoice_status" }),
                new CreateIndexModel<BankTransferReceiptDocument>(Builders<BankTransferReceiptDocument>.IndexKeys
                    .Ascending(doc => doc.PaymentId), new CreateIndexOptions<BankTransferReceiptDocument>
                    {
                        Name = "uq_bank_transfer_payment",
                        Unique = true,
                        PartialFilterExpression = Builders<BankTransferReceiptDocument>.Filter.Type(doc => doc.PaymentId, BsonType.Binary)
                    })
            ], cancellationToken: cancellationToken);

        await _context.Invoices.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<InvoiceDocument>(Builders<InvoiceDocument>.IndexKeys.Ascending(doc => doc.ClinicId)
                    .Ascending("payments.reference"), new CreateIndexOptions { Name = "ix_invoice_transfer_reference" }),
                new CreateIndexModel<InvoiceDocument>(Builders<InvoiceDocument>.IndexKeys.Ascending(doc => doc.ClinicId)
                    .Descending(doc => doc.IssuedAt), new CreateIndexOptions { Name = "ix_invoices_clinic_issued_at" })
            ], cancellationToken: cancellationToken);

        await _context.Suppliers.Indexes.CreateOneAsync(
            new CreateIndexModel<SupplierDocument>(Builders<SupplierDocument>.IndexKeys
                .Ascending(doc => doc.ClinicId).Ascending(doc => doc.NameKey),
                new CreateIndexOptions { Name = "uq_suppliers_clinic_name", Unique = true }),
            cancellationToken: cancellationToken);

        await _context.StockDocuments.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<StockPostingDocument>(Builders<StockPostingDocument>.IndexKeys
                    .Ascending(doc => doc.ClinicId).Descending(doc => doc.CreatedAt).Descending(doc => doc.Id),
                    new CreateIndexOptions { Name = "ix_stock_documents_source" }),
                new CreateIndexModel<StockPostingDocument>(Builders<StockPostingDocument>.IndexKeys
                    .Ascending(doc => doc.DestinationClinicId).Descending(doc => doc.CreatedAt).Descending(doc => doc.Id),
                    new CreateIndexOptions { Name = "ix_stock_documents_destination" })
            ], cancellationToken: cancellationToken);

        await _context.PatientPortalAccess.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<PatientPortalAccessDocument>(Builders<PatientPortalAccessDocument>.IndexKeys
                    .Ascending(doc => doc.InviteHash), new CreateIndexOptions { Name = "ix_portal_invite_hash" }),
                new CreateIndexModel<PatientPortalAccessDocument>(Builders<PatientPortalAccessDocument>.IndexKeys
                    .Ascending(doc => doc.ApprovedEmailHash), new CreateIndexOptions { Name = "ix_portal_approved_email", Sparse = true }),
                new CreateIndexModel<PatientPortalAccessDocument>(Builders<PatientPortalAccessDocument>.IndexKeys
                    .Ascending(doc => doc.SessionHash), new CreateIndexOptions { Name = "ix_portal_session_hash" }),
                new CreateIndexModel<PatientPortalAccessDocument>(Builders<PatientPortalAccessDocument>.IndexKeys
                    .Ascending(doc => doc.GoogleSubjectHash), new CreateIndexOptions<PatientPortalAccessDocument>
                    {
                        Name = "uq_portal_google_subject",
                        Unique = true,
                        PartialFilterExpression = Builders<PatientPortalAccessDocument>.Filter.Type(doc => doc.GoogleSubjectHash, BsonType.String)
                    }),
                new CreateIndexModel<PatientPortalAccessDocument>(Builders<PatientPortalAccessDocument>.IndexKeys
                    .Ascending(doc => doc.EmailSubjectHash), new CreateIndexOptions<PatientPortalAccessDocument>
                    {
                        Name = "uq_portal_email_subject", Unique = true,
                        PartialFilterExpression = Builders<PatientPortalAccessDocument>.Filter.Type(doc => doc.EmailSubjectHash, BsonType.String)
                    }),
                new CreateIndexModel<PatientPortalAccessDocument>(Builders<PatientPortalAccessDocument>.IndexKeys
                    .Ascending(doc => doc.MicrosoftSubjectHash), new CreateIndexOptions<PatientPortalAccessDocument>
                    {
                        Name = "uq_portal_microsoft_subject",
                        Unique = true,
                        PartialFilterExpression = Builders<PatientPortalAccessDocument>.Filter.Type(doc => doc.MicrosoftSubjectHash, BsonType.String)
                    }),
                new CreateIndexModel<PatientPortalAccessDocument>(Builders<PatientPortalAccessDocument>.IndexKeys
                    .Ascending(doc => doc.OtpPhoneHash), new CreateIndexOptions<PatientPortalAccessDocument>
                    {
                        Name = "uq_portal_otp_phone",
                        Unique = true,
                        PartialFilterExpression = Builders<PatientPortalAccessDocument>.Filter.Type(doc => doc.OtpPhoneHash, BsonType.String)
                    })
            ], cancellationToken: cancellationToken);

        await _context.PatientAccounts.Indexes.CreateOneAsync(
            new CreateIndexModel<PatientAccountDocument>(
                Builders<PatientAccountDocument>.IndexKeys.Ascending(doc => doc.SessionHash),
                new CreateIndexOptions { Name = "ix_portal_account_session_hash" }), cancellationToken: cancellationToken);

        await _context.PatientAccountLinks.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<PatientAccountLinkDocument>(Builders<PatientAccountLinkDocument>.IndexKeys
                        .Ascending(doc => doc.AccountSubjectHash).Ascending(doc => doc.PatientId),
                    new CreateIndexOptions { Unique = true, Name = "uq_portal_account_link" }),
                new CreateIndexModel<PatientAccountLinkDocument>(Builders<PatientAccountLinkDocument>.IndexKeys
                        .Ascending(doc => doc.PatientId).Ascending(doc => doc.ClinicId),
                    new CreateIndexOptions { Name = "ix_portal_account_link_patient" }),
                new CreateIndexModel<PatientAccountLinkDocument>(Builders<PatientAccountLinkDocument>.IndexKeys
                        .Ascending(doc => doc.AccountSubjectHash).Ascending(doc => doc.CreatedAt),
                    new CreateIndexOptions { Name = "ix_portal_account_link_account" })
            ], cancellationToken: cancellationToken);

        await _context.PatientPortalGoogleChallenges.Indexes.CreateOneAsync(
            new CreateIndexModel<PatientPortalGoogleChallengeDocument>(
                Builders<PatientPortalGoogleChallengeDocument>.IndexKeys.Ascending(doc => doc.ExpiresAt),
                new CreateIndexOptions { Name = "ttl_portal_google_challenge", ExpireAfter = TimeSpan.Zero }),
            cancellationToken: cancellationToken);

        await _context.PatientOtpChallenges.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<PatientOtpChallengeDocument>(Builders<PatientOtpChallengeDocument>.IndexKeys
                    .Ascending(doc => doc.RetainUntil), new CreateIndexOptions { Name = "ttl_patient_otp", ExpireAfter = TimeSpan.Zero }),
                new CreateIndexModel<PatientOtpChallengeDocument>(Builders<PatientOtpChallengeDocument>.IndexKeys
                    .Ascending(doc => doc.ChallengeHash), new CreateIndexOptions { Name = "uq_patient_otp_challenge", Unique = true }),
                new CreateIndexModel<PatientOtpChallengeDocument>(Builders<PatientOtpChallengeDocument>.IndexKeys
                    .Ascending(doc => doc.DeliverAt), new CreateIndexOptions { Name = "ix_patient_otp_delivery" })
            ], cancellationToken: cancellationToken);

        await _context.PromotionRedemptions.Indexes.CreateOneAsync(
            new CreateIndexModel<PromotionRedemptionDocument>(
                Builders<PromotionRedemptionDocument>.IndexKeys
                    .Ascending(document => document.SourceType)
                    .Ascending(document => document.SourceId),
                new CreateIndexOptions { Unique = true, Name = "uq_promotion_redemptions_source" }),
            cancellationToken: cancellationToken);

        await _context.PromotionRedemptions.Indexes.CreateOneAsync(
            new CreateIndexModel<PromotionRedemptionDocument>(
                Builders<PromotionRedemptionDocument>.IndexKeys.Ascending(document => document.PromoId),
                new CreateIndexOptions { Name = "ix_promotion_redemptions_promo" }),
            cancellationToken: cancellationToken);

        await _context.PromotionRedemptions.Indexes.CreateOneAsync(
            new CreateIndexModel<PromotionRedemptionDocument>(
                Builders<PromotionRedemptionDocument>.IndexKeys
                    .Ascending(document => document.PromoId)
                    .Ascending(document => document.PatientId),
                new CreateIndexOptions { Name = "ix_promotion_redemptions_promo_patient" }),
            cancellationToken: cancellationToken);

        await _context.InventoryBatches.Indexes.CreateOneAsync(
            new CreateIndexModel<InventoryBatchDocument>(
                Builders<InventoryBatchDocument>.IndexKeys.Ascending(document => document.ClinicId).Ascending(document => document.InventoryItemId).Ascending(document => document.ExpirationDate),
                new CreateIndexOptions { Name = "ix_inventory_batches_fefo" }),
            cancellationToken: cancellationToken);

        await _context.Users.Indexes.CreateOneAsync(
            new CreateIndexModel<UserDocument>(
                Builders<UserDocument>.IndexKeys.Ascending(document => document.Email),
                new CreateIndexOptions { Unique = true, Name = "uq_users_email" }),
            cancellationToken: cancellationToken);

        await _context.Roles.Indexes.CreateOneAsync(
            new CreateIndexModel<RoleDocument>(
                Builders<RoleDocument>.IndexKeys.Ascending(document => document.Name),
                new CreateIndexOptions { Unique = true, Name = "uq_roles_name" }),
            cancellationToken: cancellationToken);

        await _context.RefreshTokens.Indexes.CreateOneAsync(
            new CreateIndexModel<RefreshTokenDocument>(
                Builders<RefreshTokenDocument>.IndexKeys.Ascending(document => document.TokenHash),
                new CreateIndexOptions { Unique = true, Name = "uq_refresh_tokens_token_hash" }),
            cancellationToken: cancellationToken);

        await _context.RefreshTokens.Indexes.CreateOneAsync(
            new CreateIndexModel<RefreshTokenDocument>(
                Builders<RefreshTokenDocument>.IndexKeys.Ascending(document => document.UserId),
                new CreateIndexOptions { Name = "ix_refresh_tokens_user_id" }),
            cancellationToken: cancellationToken);

        await _context.RefreshTokens.Indexes.CreateOneAsync(
            new CreateIndexModel<RefreshTokenDocument>(
                Builders<RefreshTokenDocument>.IndexKeys.Ascending(document => document.ExpiresAt),
                new CreateIndexOptions { ExpireAfter = TimeSpan.Zero, Name = "ttl_refresh_tokens_expires_at" }),
            cancellationToken: cancellationToken);

        // Clinics
        await _context.Clinics.Indexes.CreateOneAsync(
            new CreateIndexModel<ClinicDocument>(
                Builders<ClinicDocument>.IndexKeys.Ascending(document => document.Name),
                new CreateIndexOptions { Name = "ix_clinics_name" }),
            cancellationToken: cancellationToken);

        // Doctors
        await _context.Doctors.Indexes.CreateOneAsync(
            new CreateIndexModel<DoctorDocument>(
                Builders<DoctorDocument>.IndexKeys.Ascending(document => document.UserId),
                new CreateIndexOptions { Unique = true, Name = "uq_doctors_user_id" }),
            cancellationToken: cancellationToken);

        await _context.Doctors.Indexes.CreateOneAsync(
            new CreateIndexModel<DoctorDocument>(
                Builders<DoctorDocument>.IndexKeys.Ascending(document => document.MedicalLicenseNumber),
                new CreateIndexOptions { Unique = true, Name = "uq_doctors_medical_license_number" }),
            cancellationToken: cancellationToken);

        await _context.Doctors.Indexes.CreateOneAsync(
            new CreateIndexModel<DoctorDocument>(
                Builders<DoctorDocument>.IndexKeys.Ascending(document => document.ClinicId),
                new CreateIndexOptions { Name = "ix_doctors_clinic_id" }),
            cancellationToken: cancellationToken);

        await _context.Doctors.Indexes.CreateOneAsync(
            new CreateIndexModel<DoctorDocument>(
                Builders<DoctorDocument>.IndexKeys.Ascending("workSchedules.dayOfWeek"),
                new CreateIndexOptions { Name = "ix_doctors_work_schedules_day_of_week" }),
            cancellationToken: cancellationToken);

        // Treatment Plans
        await _context.TreatmentPlans.Indexes.CreateOneAsync(
            new CreateIndexModel<TreatmentPlanDocument>(
                Builders<TreatmentPlanDocument>.IndexKeys.Ascending(document => document.PatientId),
                new CreateIndexOptions { Name = "ix_treatment_plans_patient_id" }),
            cancellationToken: cancellationToken);

        // Payroll
        await _context.StaffSalaryHistory.Indexes.CreateOneAsync(
            new CreateIndexModel<StaffSalaryHistoryDocument>(
                Builders<StaffSalaryHistoryDocument>.IndexKeys
                    .Ascending(document => document.UserId)
                    .Ascending(document => document.EffectiveFrom),
                new CreateIndexOptions { Unique = true, Name = "ix_staff_salary_history_user_effective" }),
            cancellationToken: cancellationToken);

        await _context.StaffBonuses.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<StaffBonusDocument>(
                    Builders<StaffBonusDocument>.IndexKeys
                        .Ascending(document => document.Period)
                        .Ascending(document => document.UserId),
                    new CreateIndexOptions { Name = "ix_staff_bonuses_period_user" }),
                new CreateIndexModel<StaffBonusDocument>(
                    Builders<StaffBonusDocument>.IndexKeys
                        .Ascending(document => document.UserId)
                        .Descending(document => document.AwardedAt),
                    new CreateIndexOptions { Name = "ix_staff_bonuses_user_awarded" })
            ],
            cancellationToken: cancellationToken);

        await _context.PayrollItems.Indexes.CreateOneAsync(
            new CreateIndexModel<PayrollItemDocument>(
                Builders<PayrollItemDocument>.IndexKeys
                    .Ascending(document => document.Period)
                    .Ascending(document => document.UserId),
                new CreateIndexOptions { Unique = true, Name = "ix_payroll_items_period_user" }),
            cancellationToken: cancellationToken);

        // Treatment Steps (Doctor Revenue & Clinic Dashboard reporting)
        await _context.TreatmentSteps.Indexes.CreateOneAsync(
            new CreateIndexModel<TreatmentStepDocument>(
                Builders<TreatmentStepDocument>.IndexKeys
                    .Ascending(document => document.ClinicId)
                    .Ascending(document => document.Status)
                    .Descending(document => document.CompletedAt),
                new CreateIndexOptions { Name = "ix_treatment_steps_clinic_status_completed_at" }),
            cancellationToken: cancellationToken);

        await _context.Database.GetCollection<EmployeeProfile>(MongoEmployeeRepository.Collection)
            .Indexes.CreateOneAsync(new CreateIndexModel<EmployeeProfile>(
                Builders<EmployeeProfile>.IndexKeys.Ascending(x => x.ClinicId).Descending(x => x.CreatedAt).Ascending(x => x.Id),
                new CreateIndexOptions { Name = "ix_employees_clinic_created" }), cancellationToken: cancellationToken);

        // Expenses (Financial Dashboard & Stock Receipt deduplication)
        await _context.Expenses.Indexes.CreateManyAsync(
            [
                new CreateIndexModel<ExpenseDocument>(
                    Builders<ExpenseDocument>.IndexKeys
                        .Ascending(document => document.ClinicId)
                        .Descending(document => document.ExpenseDate),
                    new CreateIndexOptions { Name = "ix_expenses_clinic_date" }),
                new CreateIndexModel<ExpenseDocument>(
                    Builders<ExpenseDocument>.IndexKeys
                        .Ascending(document => document.ClinicId)
                        .Ascending(document => document.SourceType)
                        .Ascending(document => document.SourceId),
                    new CreateIndexOptions<ExpenseDocument>
                    {
                        Name = "uq_expenses_clinic_source",
                        Unique = true,
                        PartialFilterExpression = Builders<ExpenseDocument>.Filter.Type(
                            document => document.SourceId,
                            BsonType.Binary)
                    })
            ],
            cancellationToken: cancellationToken);
    }
}
