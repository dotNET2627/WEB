using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Administration;
using DentalManagement.Application.Patients;
using DentalManagement.Infrastructure.Caching;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Indexes;
using DentalManagement.Infrastructure.Persistence.Migrations;
using DentalManagement.Infrastructure.Persistence.Repositories;
using DentalManagement.Infrastructure.Storage;
using DentalManagement.Infrastructure.Transactions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace DentalManagement.Infrastructure.DependencyInjection;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        MongoSerializationConfiguration.Configure();

        services.AddOptions<MongoDbOptions>()
            .BindConfiguration(MongoDbOptions.SectionName)
            .Validate(options => !string.IsNullOrWhiteSpace(options.ConnectionString), "MongoDb:ConnectionString is required.")
            .ValidateOnStart();

        services.AddOptions<DentalManagement.Infrastructure.Security.JwtOptions>()
            .BindConfiguration(DentalManagement.Infrastructure.Security.JwtOptions.SectionName);

        services.AddOptions<FileStorageOptions>()
            .BindConfiguration(FileStorageOptions.SectionName);

        services.AddSingleton<MongoDatabaseContext>();
        services.AddSingleton<MongoSessionAccessor>();
        services.AddSingleton<MongoIndexInitializer>();
        services.AddHostedService<MongoIndexInitializerHostedService>();
        services.AddSingleton<PortalAccountLinkBackfill>();
        services.AddSingleton<GlobalPatientBackfill>();
        services.AddHostedService<MongoDataMigrationHostedService>();

        // Redis – IDistributedCache (used for output cache and token blacklist)
        services.AddOptions<RedisOptions>()
            .BindConfiguration(RedisOptions.SectionName)
            .ValidateOnStart();

        services.AddStackExchangeRedisCache(opt =>
        {
            var redisOpts = configuration
                .GetSection(RedisOptions.SectionName)
                .Get<RedisOptions>() ?? new RedisOptions();
            opt.Configuration = redisOpts.ConnectionString;
            opt.InstanceName = redisOpts.InstanceName;
        });

        services.AddSingleton<IClock, DentalManagement.Infrastructure.Services.SystemClock>();
        services.AddSingleton<IPatientCodeGenerator, MongoPatientCodeGenerator>();
        services.AddSingleton<IPasswordHasher, DentalManagement.Infrastructure.Security.BcryptPasswordHasher>();
        services.AddSingleton<ITokenService, DentalManagement.Infrastructure.Security.JsonWebTokenService>();

        services.AddScoped<IUserRepository, MongoUserRepository>();
        services.AddScoped<IRoleRepository, MongoRoleRepository>();
        services.AddScoped<IRefreshTokenRepository, MongoRefreshTokenRepository>();

        services.AddScoped<IPatientRepository, MongoPatientRepository>();
        services.AddScoped<ITreatmentProgressRepository, MongoTreatmentProgressRepository>();
        services.AddScoped<IPrescriptionRepository, MongoPrescriptionRepository>();
        services.AddScoped<IAuditRepository, MongoAuditRepository>();
        services.AddScoped<IMedicalImageRepository, MongoMedicalImageRepository>();
        services.AddScoped<IClinicRepository, MongoClinicRepository>();
        services.AddScoped<IDoctorRepository, MongoDoctorRepository>();
        services.AddScoped<IAppointmentRepository, MongoAppointmentRepository>();
        services.AddScoped<IInventoryItemRepository, MongoInventoryItemRepository>();
        services.AddScoped<IStockDocumentRepository, MongoStockDocumentRepository>();
        services.AddScoped<ISupplierRepository, MongoSupplierRepository>();
        services.AddScoped<MongoPatientPortalAccessRepository>();
        services.AddScoped<IPatientPortalAccessRepository>(sp => sp.GetRequiredService<MongoPatientPortalAccessRepository>());
        services.AddScoped<IPatientAccountLock>(sp => sp.GetRequiredService<MongoPatientPortalAccessRepository>());
        services.AddScoped<IPatientAccountLinkRepository, MongoPatientAccountLinkRepository>();
        services.AddScoped<IPatientAccountRepository, MongoPatientAccountRepository>();
        services.AddScoped<IPatientCredentialRepository, MongoPatientAccountRepository>();
        services.AddScoped<IPatientOtpRepository, MongoPatientOtpRepository>();
        services.AddScoped<IInventoryBatchRepository, MongoInventoryBatchRepository>();
        services.AddScoped<IInventoryTransactionRepository, MongoInventoryTransactionRepository>();
        services.AddScoped<ITreatmentPlanRepository, MongoTreatmentPlanRepository>();
        services.AddScoped<ITreatmentStepRepository, MongoTreatmentStepRepository>();
        services.AddScoped<IFollowUpRecallRepository, MongoFollowUpRecallRepository>();
        services.AddScoped<INotificationRepository, MongoNotificationRepository>();
        services.AddScoped<IServiceRepository, MongoServiceRepository>();
        services.AddScoped<IServiceCategoryRepository, MongoServiceCategoryRepository>();
        services.AddScoped<IDiscountPromoRepository, MongoDiscountPromoRepository>();
        services.AddScoped<IInvoiceRepository, MongoInvoiceRepository>();
        services.AddScoped<IBankTransferReceiptRepository, MongoBankTransferReceiptRepository>();
        services.AddScoped<IInsuranceClaimRepository, MongoInsuranceClaimRepository>();
        services.AddScoped<ICashierShiftRepository, MongoCashierShiftRepository>();
        services.AddScoped<IExpenseRepository, MongoExpenseRepository>();
        services.AddScoped<IEmployeeRepository, MongoEmployeeRepository>();
        services.AddScoped<IStaffSalaryRepository, MongoStaffSalaryRepository>();
        services.AddScoped<IStaffBonusRepository, MongoStaffBonusRepository>();
        services.AddScoped<IPayrollPeriodRepository, MongoPayrollPeriodRepository>();

        services.AddScoped<ITransactionRunner, MongoTransactionRunner>();
        services.AddSingleton<ITreatmentPlanPdfGenerator, DentalManagement.Infrastructure.Services.Pdf.QuestPdfTreatmentPlanGenerator>();
        services.AddScoped<IClinicalAnalyticsService, DentalManagement.Infrastructure.Services.Analytics.MongoClinicalAnalyticsService>();
        services.AddScoped<DentalManagement.Application.Reports.IClinicDashboard, DentalManagement.Infrastructure.Services.Analytics.MongoClinicDashboard>();

        // Local disk file storage for medical images (Storage:RootPath, default storage/medical-images).
        services.AddSingleton<IFileStorage>(serviceProvider =>
        {
            var options = serviceProvider.GetRequiredService<IOptions<FileStorageOptions>>().Value;
            var environment = serviceProvider.GetRequiredService<IHostEnvironment>();
            return new LocalFileStorage(FileStorageOptions.ResolveRootPath(options.RootPath, environment.ContentRootPath));
        });

        return services;
    }
}
