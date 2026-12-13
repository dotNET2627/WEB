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
            var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("GlobalExceptionHandler");
            var exception = context.Features.Get<Microsoft.AspNetCore.Diagnostics.IExceptionHandlerFeature>()?.Error;

            // Invalid request payloads and domain guard failures are client errors, not server faults.
            var (statusCode, title, detail) = exception switch
            {
                BadHttpRequestException bad => (bad.StatusCode, "Yêu cầu không hợp lệ.", "Dữ liệu gửi lên không đúng định dạng."),
                ArgumentException argument => (StatusCodes.Status400BadRequest, "Dữ liệu không hợp lệ.", argument.Message),
                _ => (StatusCodes.Status500InternalServerError, "An unexpected server error occurred.", (string?)null)
            };

            if (statusCode >= 500)
            {
                logger.LogError(exception, "Uncaught exception occurred: {ExceptionType} - {Message}", exception?.GetType().Name, exception?.Message);
            }
            else
            {
                logger.LogWarning(exception, "Rejected request at {Path}: {ExceptionType} - {Message}", context.Request.Path, exception?.GetType().Name, exception?.Message);
            }

            await Results.Problem(statusCode: statusCode, title: title, detail: detail).ExecuteAsync(context);
        }));

        var urls = app.Configuration["ASPNETCORE_URLS"] ?? string.Empty;
        if (!app.Environment.IsDevelopment() && urls.Contains("https://", StringComparison.OrdinalIgnoreCase))
        {
            app.UseHttpsRedirection();
        }

        app.UseCors("Frontend");

        app.UseAuthentication();
        app.UseRateLimiter();
        app.UseAuthorization();

        return app;
    }
}
