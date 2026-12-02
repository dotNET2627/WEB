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

public sealed class PatientGoogleAuthenticationTests
{
    private const string ClientId = "test.apps.googleusercontent.com";
    private const string Issuer = "https://accounts.google.com";

    [Theory]
    [InlineData("Google", Issuer, ClientId, false, false, true)]
    [InlineData("Google", "accounts.google.com", ClientId, false, false, true)]
    [InlineData("Google", "https://id.example.test", ClientId, false, false, false)]
    [InlineData("Google", Issuer, "wrong.apps.googleusercontent.com", false, false, false)]
    [InlineData("Google", Issuer, ClientId, true, false, false)]
    [InlineData("Google", Issuer, ClientId, false, true, false)]
    [InlineData("Bearer", Issuer, ClientId, false, false, false)]
    public async Task SchemeAcceptsOnlyCurrentTokensForItsClientFromGoogle(string prefix, string issuer,
        string audience, bool expired, bool wrongKey, bool accepted)
    {
        using var trusted = RSA.Create(2048);
        using var untrusted = RSA.Create(2048);
        var publicKey = new RsaSecurityKey(trusted.ExportParameters(false)) { KeyId = "test-key" };
        var signingKey = new RsaSecurityKey(wrongKey ? untrusted : trusted) { KeyId = publicKey.KeyId };
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["PatientGoogle:ClientId"] = ClientId }).Build();
        var services = new ServiceCollection().AddLogging();
        services.AddAuthentication().AddPatientGoogle(configuration);
        services.PostConfigure<JwtBearerOptions>(PatientGoogleAuthentication.Scheme, options =>
        {
            var metadata = new OpenIdConnectConfiguration { Issuer = Issuer };
            metadata.SigningKeys.Add(publicKey);
            options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(metadata);
        });
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();
        var context = new DefaultHttpContext { RequestServices = scope.ServiceProvider };
        var now = DateTime.UtcNow;
        var token = new JwtSecurityToken(issuer, audience,
            [new Claim("sub", "synthetic-patient"), new Claim("nonce", new string('A', 64))],
            notBefore: now.AddMinutes(-15), expires: now.AddMinutes(expired ? -1 : 5),
            signingCredentials: new SigningCredentials(signingKey, SecurityAlgorithms.RsaSha256));
        context.Request.Headers.Authorization = prefix + " " + new JwtSecurityTokenHandler().WriteToken(token);

        var result = await context.AuthenticateAsync(PatientGoogleAuthentication.Scheme);

        Assert.Equal(accepted, result.Succeeded);
        if (accepted)
        {
            Assert.Equal("synthetic-patient", result.Principal?.FindFirstValue("sub"));
            Assert.Equal(new string('A', 64), result.Principal?.FindFirstValue("nonce"));
        }
    }
}
