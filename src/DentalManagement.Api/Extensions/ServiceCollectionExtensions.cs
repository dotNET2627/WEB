using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using DentalManagement.Api.Filters;
using DentalManagement.Api.HostedServices;
using DentalManagement.Api.Security;
using DentalManagement.Api.Services;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Insurance.UpdateClaimStatus;
using DentalManagement.Domain.Insurance;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Security;
using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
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
        services.ConfigureHttpJsonOptions(options =>
        {
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<TreatmentPlanStatus>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<TreatmentStepStatus>(allowIntegerValues: false));
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<InsuranceType>());
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter<ClaimStatusAction>());
        });
        services.AddHttpContextAccessor();

        // Current User Abstraction
        services.AddScoped<ICurrentUser, CurrentUser>();

        // CORS
        var rawOrigins = configuration["Frontend:Origin"] ?? "http://localhost:3000";
        var allowedOrigins = rawOrigins
            .Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        services.AddCors(options =>
        {
            options.AddPolicy("Frontend", policy => policy
                .WithOrigins(allowedOrigins)
                .SetIsOriginAllowedToAllowWildcardSubdomains()
                .AllowAnyHeader()
                .AllowAnyMethod()
                .AllowCredentials());
        });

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

        services.AddAuthentication(options =>
        {
            options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
            options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        })
        .AddJwtBearer(options =>
        {
            options.MapInboundClaims = false;
            options.RequireHttpsMetadata = !environment.IsDevelopment();
            options.SaveToken = false;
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

        // Dynamic RBAC Policy Provider
        services.AddSingleton<IAuthorizationPolicyProvider, DynamicPermissionPolicyProvider>();
        services.AddSingleton<IAuthorizationHandler, PermissionAuthorizationHandler>();
        services.AddAuthorization();

        // Rate Limiting
        services.AddRateLimiter(options =>
        {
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
        });

        // FluentValidation Endpoint Filters
        services.AddValidatorsFromAssemblyContaining<Program>();
        services.AddScoped(typeof(ValidationFilter<>));

        // VietQR Options
        var vietQrOptions = configuration.GetSection(DentalManagement.Application.Invoices.VietQr.VietQrOptions.SectionName)
            .Get<DentalManagement.Application.Invoices.VietQr.VietQrOptions>() ?? new DentalManagement.Application.Invoices.VietQr.VietQrOptions();
        services.AddSingleton(vietQrOptions);

        // Data Seeder HostedService
        services.AddHostedService<DatabaseSeedHostedService>();

        return services;
    }
}
