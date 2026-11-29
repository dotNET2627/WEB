using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;

namespace DentalManagement.Api.Filters;

public sealed class AdminPasswordFilter(IUserRepository users, ICurrentUser current, IPasswordHasher passwords) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var secret = context.HttpContext.Request.Headers["X-Admin-Password"].ToString();
        if (current.UserId is not { } id || secret.Length is < 1 or > 512 ||
            await users.GetByIdAsync(id, context.HttpContext.RequestAborted) is not { IsActive: true } user ||
            !passwords.Verify(secret, user.PasswordHash))
            return Results.Problem(statusCode: 403, detail: "Nhập lại mật khẩu quản trị để xác nhận thao tác.");

        return await next(context);
    }
}
