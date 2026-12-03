using Microsoft.AspNetCore.HttpOverrides;

namespace DentalManagement.Api.Extensions;

public static class ApplicationBuilderExtensions
{
    public static WebApplication UseApiPipeline(this WebApplication app)
    {
        var forwardedHeadersOptions = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost,
            ForwardLimit = 2
        };
        forwardedHeadersOptions.KnownIPNetworks.Clear();
        forwardedHeadersOptions.KnownProxies.Clear();
        app.UseForwardedHeaders(forwardedHeadersOptions);

        app.UseExceptionHandler(exceptionApp => exceptionApp.Run(async context =>
        {
            await Results.Problem(
                statusCode: StatusCodes.Status500InternalServerError,
                title: "An unexpected server error occurred.").ExecuteAsync(context);
        }));

        var urls = app.Configuration["ASPNETCORE_URLS"] ?? string.Empty;
        if (!app.Environment.IsDevelopment() && urls.Contains("https://", StringComparison.OrdinalIgnoreCase))
        {
            app.UseHttpsRedirection();
        }

        app.UseCors("Frontend");

        app.UseRateLimiter();

        app.UseAuthentication();
        app.UseAuthorization();

        return app;
    }
}
