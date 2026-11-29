using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace DentalManagement.Api.Security;

public sealed record PatientGoogleOptions(string? ClientId)
{
    public bool Enabled => !string.IsNullOrWhiteSpace(ClientId);
}

public static class PatientGoogleAuthentication
{
    public const string Scheme = "PatientGoogle";
    private const string HeaderPrefix = "Google ";

    public static void AddPatientGoogle(this AuthenticationBuilder authentication, IConfiguration configuration)
    {
        var options = new PatientGoogleOptions(configuration["PatientGoogle:ClientId"]?.Trim());
        authentication.Services.AddSingleton(options);
        if (!options.Enabled) return;

        authentication.AddJwtBearer(Scheme, bearer =>
        {
            bearer.Authority = "https://accounts.google.com";
            bearer.RequireHttpsMetadata = true;
            bearer.MapInboundClaims = false;
            bearer.SaveToken = false;
            bearer.IncludeErrorDetails = false;
            bearer.TokenValidationParameters = new TokenValidationParameters
            {
                ValidIssuers = ["https://accounts.google.com", "accounts.google.com"],
                ValidAudience = options.ClientId,
                IgnoreTrailingSlashWhenValidatingAudience = false,
                ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
                ValidateIssuerSigningKey = true,
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromSeconds(15)
            };
            bearer.Events = new JwtBearerEvents
            {
                OnMessageReceived = context =>
                {
                    var authorization = context.Request.Headers.Authorization.ToString();
                    if (authorization.StartsWith(HeaderPrefix, StringComparison.Ordinal) &&
                        authorization.Length is > 7 and <= 8199)
                        context.Token = authorization[HeaderPrefix.Length..];
                    else
                        context.NoResult();
                    return Task.CompletedTask;
                }
            };
        });
    }
}
