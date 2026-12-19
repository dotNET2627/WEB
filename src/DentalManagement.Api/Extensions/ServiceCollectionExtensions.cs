using System.Net;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using DentalManagement.Api.Filters;
using DentalManagement.Api.HostedServices;
using DentalManagement.Api.Security;
using DentalManagement.Api.Services;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Insurance.UpdateClaimStatus;
using DentalManagement.Application.Invoices.VietQr;
using DentalManagement.Application.PatientPortal;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Insurance;
using DentalManagement.Domain.Inventory;
using DentalManagement.Domain.Patients;
using DentalManagement.Domain.Recalls;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Security;
using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;

namespace DentalManagement.Api.Extensions;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddApiServices(
        this IServiceCollection services,
        IConfiguration configuration,
        IWebHostEnvironment environment)
    {
        services.AddProblemDetails();
        services.AddHealthChecks()
            .AddCheck<MongoReadinessCheck>("mongodb", timeout: TimeSpan.FromSeconds(3), tags: ["ready"])
            .AddCheck<RedisReadinessCheck>("redis", timeout: TimeSpan.FromSeconds(3), tags: ["ready"]);
        services.ConfigureHttpJsonOptions(options =>
        {
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<StockDocumentKind>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<StockDocumentStatus>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<StockIssuePurpose>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<TreatmentPlanStatus>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<TreatmentStepStatus>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<InsuranceType>());
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<ClaimStatusAction>());
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<PatientSource>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<PatientVerificationStatus>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<FollowUpRecallStatus>(allowIntegerValues: false));
        });
        services.AddHttpContextAccessor();

        var trustedProxy = configuration["Proxy:TrustedAddress"]?.Trim();
        if (!string.IsNullOrEmpty(trustedProxy))
        {
            if (!IPAddress.TryParse(trustedProxy, out var proxyAddress))
                throw new InvalidOperationException("Proxy:TrustedAddress must be a single IP address.");
            services.Configure<ForwardedHeadersOptions>(options =>
            {
                options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
                options.KnownIPNetworks.Clear();
                options.KnownProxies.Clear();
                options.KnownProxies.Add(proxyAddress);
                options.ForwardLimit = 1;
            });
        }
        else if (configuration.GetValue<bool>("Proxy:TerminatesHttps"))
        {
            throw new InvalidOperationException("Proxy:TrustedAddress is required when Proxy:TerminatesHttps is enabled.");
        }

        // Current User Abstraction
        services.AddScoped<ICurrentUser, CurrentUser>();
        services.AddScoped<MedicineExcelService>();
        services.AddScoped<InventoryExcelService>();
        services.AddScoped<StockDocumentExcelService>();
        services.AddScoped<ServiceExcelService>();

        // CORS
        var rawOrigins = configuration["Frontend:Origin"] ?? "http://localhost:3000";
        var allowedOrigins = rawOrigins
            .Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var frontendOrigin = allowedOrigins.FirstOrDefault() ?? "http://localhost:3000";
        services.AddCors(options =>
        {
            options.AddPolicy("Frontend", policy => policy
                .SetIsOriginAllowed(origin =>
                    allowedOrigins.Any(o => string.Equals(origin, o, StringComparison.OrdinalIgnoreCase))
                    || allowedOrigins.Any(o => o.StartsWith("*.") && HostMatchesWildcard(origin, o))
                    || (environment.IsDevelopment() && Uri.TryCreate(origin, UriKind.Absolute, out var uri)
                        && uri.Scheme is "http" or "https" && uri.Host == "localhost"))
                .AllowAnyHeader()
                .AllowAnyMethod()
                .AllowCredentials());
        });

        static bool HostMatchesWildcard(string origin, string pattern)
        {
            if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)) return false;
            var domain = pattern[2..]; // remove "*."
            return uri.Host.EndsWith(domain, StringComparison.OrdinalIgnoreCase);
        }

        // JWT Authentication
        var jwtOptions = configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
        const string developmentKey = "DentalManagementEnterpriseSecretKeyWithMoreThan256BitsLength2026!";
        if (environment.IsDevelopment() && string.IsNullOrWhiteSpace(jwtOptions.SecretKey))
        {
            jwtOptions.SecretKey = developmentKey;
        }

        if (string.IsNullOrWhiteSpace(jwtOptions.SecretKey) || Encoding.UTF8.GetByteCount(jwtOptions.SecretKey) < 32
            || (!environment.IsDevelopment() && (jwtOptions.SecretKey == developmentKey || jwtOptions.SecretKey.StartsWith("ChangeMe", StringComparison.OrdinalIgnoreCase))))
        {
            throw new InvalidOperationException("Configure Jwt:SecretKey with a unique key of at least 32 bytes.");
        }

        services.PostConfigure<JwtOptions>(options => options.SecretKey = jwtOptions.SecretKey);
        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.SecretKey));

        var authentication = services.AddAuthentication(options =>
        {
            options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
            options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        })
        .AddJwtBearer(options =>
        {
            options.MapInboundClaims = false;
            options.RequireHttpsMetadata = !environment.IsDevelopment();
            options.SaveToken = false;
            options.Events = new JwtBearerEvents
            {
                OnTokenValidated = StaffTokenValidation.ValidateAsync
            };
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = jwtOptions.Issuer,
                ValidateAudience = true,
                ValidAudience = jwtOptions.Audience,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = signingKey,
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromSeconds(15)
            };
        });
        authentication.AddPatientGoogle(configuration);

        // Dynamic RBAC Policy Provider
        services.AddSingleton<IAuthorizationPolicyProvider, DynamicPermissionPolicyProvider>();
        services.AddSingleton<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddAuthorization(options =>
        {
            options.AddPolicy(PermissionAuthorizationHandler.SuperAdminPolicy, policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context => PermissionAuthorizationHandler.IsSuperAdmin(context.User)));
            options.AddPolicy(DefaultPermissions.Appointments.Confirm, policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context =>
                    PermissionAuthorizationHandler.HasPermission(context.User, DefaultPermissions.Appointments.Confirm)
                    || PermissionAuthorizationHandler.HasPermission(context.User, DefaultPermissions.Appointments.Update)));
            // Exam transitions: doctors (treat) and front-desk (check-in) both drive them.
            foreach (var policyName in new[] { "appointments.start-exam", "appointments.complete" })
            {
                options.AddPolicy(policyName, policy =>
                    policy.RequireAuthenticatedUser().RequireAssertion(context =>
                        PermissionAuthorizationHandler.HasPermission(context.User, DefaultPermissions.Appointments.Treat)
                        || PermissionAuthorizationHandler.HasPermission(context.User, DefaultPermissions.Appointments.CheckIn)));
            }
        });

        // Rate Limiting
        services.AddRateLimiter(options =>
        {
            options.AddPolicy("portal-access", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            options.AddPolicy("portal-identity", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            options.AddPolicy("bank-transfer-event", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            options.AddPolicy("portal-otp", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 90, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

            // Login rate limit: 5 requests / 1 minute per IP
            options.AddPolicy("auth-login", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 5,
                        Window = TimeSpan.FromMinutes(1),
                        QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                        QueueLimit = 0
                    }));

            // Refresh requests from staff in one clinic can share a single IP.
            options.AddPolicy("auth-refresh", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 60,
                        Window = TimeSpan.FromMinutes(1),
                        QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                        QueueLimit = 0
                    }));

            // Impersonate clinic (SuperAdmin only): 10 requests / 1 minute per user
            options.AddPolicy("auth-impersonate", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.User.FindFirst("sub")?.Value ?? httpContext.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 10,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));

            options.AddPolicy("credential-write", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: httpContext.User.FindFirst("sub")?.Value ?? "anonymous",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 20,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));
        });

        // FluentValidation Endpoint Filters
        services.AddValidatorsFromAssemblyContaining<Program>();
        services.AddScoped(typeof(ValidationFilter<>));

        // VietQR Options
        var vietQrOptions = configuration.GetSection(DentalManagement.Application.Invoices.VietQr.VietQrOptions.SectionName)
            .Get<DentalManagement.Application.Invoices.VietQr.VietQrOptions>() ?? new DentalManagement.Application.Invoices.VietQr.VietQrOptions();
        services.AddSingleton(vietQrOptions);
        var reconciliation = configuration.GetSection(TransferReconciliationOptions.SectionName)
            .Get<TransferReconciliationOptions>() ?? new TransferReconciliationOptions();
        if (!reconciliation.IsValid())
            throw new InvalidOperationException("TransferReconciliation requires one valid channel, receiving account and unique signing key per clinic.");
        services.AddSingleton(reconciliation);

        var patientOtp = configuration.GetSection(PatientOtpOptions.SectionName).Get<PatientOtpOptions>() ?? new PatientOtpOptions();
        if (patientOtp.Configured && (!patientOtp.Enabled || patientOtp.RelayAddress is not { } relay ||
            relay.Scheme != Uri.UriSchemeHttps && !(environment.IsDevelopment() && relay.IsLoopback && relay.Scheme == Uri.UriSchemeHttp)))
            throw new InvalidOperationException("Configure PatientOtp with a valid HTTPS relay, relay token and 32-byte hex code key.");
        services.AddSingleton(patientOtp);
        if (patientOtp.Enabled)
        {
            services.AddHttpClient<PatientOtpRelay>(client => client.Timeout = TimeSpan.FromSeconds(8))
                .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
            services.AddHostedService<PatientOtpDeliveryWorker>();
        }

        // Data Seeder HostedService
        services.AddSingleton<IPortalEmailSender, GmailPortalSender>();
        var demoIds = environment.IsDevelopment()
            ? (configuration["PatientPortal:DemoPatientIds"] ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries)
                .Select(Guid.Parse).ToHashSet()
            : new HashSet<Guid>();
        services.AddSingleton(new RecordLoginOptions(demoIds));
        services.AddScoped<PatientRecordLogin>();
        services.AddHostedService<DatabaseSeedHostedService>();

        return services;
    }
}
