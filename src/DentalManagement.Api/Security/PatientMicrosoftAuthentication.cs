using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace DentalManagement.Api.Security;

public sealed record PatientMicrosoftOptions(string? ClientId);

public static class PatientMicrosoftAuthentication
{
    public const string Scheme = "PatientMicrosoft";
    private const string ConsumerTenant = "9188040d-6c67-4c5b-b112-36a304b66dad";

    public static void AddPatientMicrosoft(this AuthenticationBuilder authentication, IConfiguration configuration)
    {
        var clientId = configuration["PatientMicrosoft:ClientId"]?.Trim();
        authentication.Services.AddSingleton(new PatientMicrosoftOptions(clientId));
        if (string.IsNullOrEmpty(clientId)) return;

        authentication.AddJwtBearer(Scheme, bearer =>
        {
            bearer.Authority = "https://login.microsoftonline.com/consumers/v2.0";
            bearer.RequireHttpsMetadata = true;
            bearer.MapInboundClaims = false;
            bearer.SaveToken = false;
            bearer.IncludeErrorDetails = false;
            bearer.TokenValidationParameters = new TokenValidationParameters
            {
                ValidIssuer = $"https://login.microsoftonline.com/{ConsumerTenant}/v2.0",
                ValidAudience = clientId,
                IgnoreTrailingSlashWhenValidatingAudience = false,
                ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
                ValidateIssuerSigningKey = true,
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromSeconds(15)
            };
            bearer.Events = new JwtBearerEvents
            {
                OnMessageReceived = context => PatientGoogleAuthentication.ReadIdentityToken(context, "Microsoft "),
                OnTokenValidated = context =>
                {
                    if (context.Principal?.FindFirstValue("tid") != ConsumerTenant)
                        context.Fail("Unexpected tenant.");
                    return Task.CompletedTask;
                }
            };
        });
    }
}
