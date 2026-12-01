using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using DentalManagement.Api.Security;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace DentalManagement.Api.Tests;

public sealed class PatientMicrosoftAuthenticationTests
{
    private const string Tenant = "9188040d-6c67-4c5b-b112-36a304b66dad";
    private const string Issuer = "https://login.microsoftonline.com/" + Tenant + "/v2.0";
    private const string Client = "mock-microsoft-web-client";

    [Theory]
    [InlineData("Microsoft", Tenant, Issuer, Client, false, true)]
    [InlineData("Google", Tenant, Issuer, Client, false, false)]
    [InlineData("Microsoft", "wrong-tenant", Issuer, Client, false, false)]
    [InlineData("Microsoft", Tenant, "https://issuer.example.test", Client, false, false)]
    [InlineData("Microsoft", Tenant, Issuer, "wrong-client", false, false)]
    [InlineData("Microsoft", Tenant, Issuer, Client, true, false)]
    public async Task AcceptsOnlyCurrentTokensForPersonalAccounts(string schemePrefix, string tenant, string issuer,
        string audience, bool expired, bool accepted)
    {
        using var rsa = RSA.Create(2048);
        var key = new RsaSecurityKey(rsa) { KeyId = "test-key" };
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["PatientMicrosoft:ClientId"] = Client }).Build();
        var services = new ServiceCollection().AddLogging();
        services.AddAuthentication().AddPatientMicrosoft(configuration);
        services.PostConfigure<JwtBearerOptions>(PatientMicrosoftAuthentication.Scheme, options =>
        {
            var metadata = new OpenIdConnectConfiguration { Issuer = Issuer };
            metadata.SigningKeys.Add(new RsaSecurityKey(rsa.ExportParameters(false)) { KeyId = key.KeyId });
            options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(metadata);
        });
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();
        var context = new DefaultHttpContext { RequestServices = scope.ServiceProvider };
        var now = DateTime.UtcNow;
        var token = new JwtSecurityToken(issuer, audience,
            [new Claim("sub", "synthetic-account"), new Claim("tid", tenant)],
            notBefore: now.AddMinutes(-15), expires: now.AddMinutes(expired ? -1 : 5),
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.RsaSha256));
        context.Request.Headers.Authorization = schemePrefix + " " + new JwtSecurityTokenHandler().WriteToken(token);

        var result = await context.AuthenticateAsync(PatientMicrosoftAuthentication.Scheme);

        Assert.Equal(accepted, result.Succeeded);
    }
}
