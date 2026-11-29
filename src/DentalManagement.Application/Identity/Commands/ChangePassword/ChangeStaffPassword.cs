using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Identity.Commands.ChangePassword;

public sealed record ChangeStaffPasswordRequest(string? CurrentPassword, string? NewPassword);

public sealed class ChangeStaffPassword(
    IUserRepository users, IAuditRepository audit, IPasswordHasher passwords, IClock clock, ITransactionRunner transactions)
{
    public Task<Result> ChangeAsync(Guid userId, ChangeStaffPasswordRequest request, string? ip, CancellationToken ct)
    {
        if (request.CurrentPassword is not { Length: > 0 and <= 512 } current ||
            request.NewPassword is not { Length: >= 12 and <= 128 } next ||
            string.IsNullOrWhiteSpace(next) || current == next)
            return Task.FromResult(Result.Failure("auth.invalid_password", "Mật khẩu mới phải khác mật khẩu hiện tại và có từ 12 đến 128 ký tự."));

        return transactions.ExecuteAsync(async token =>
        {
            var user = await users.GetByIdAsync(userId, token);
            if (user is not { IsActive: true } || !passwords.Verify(current, user.PasswordHash))
                return Result.Failure("auth.incorrect_password", "Mật khẩu hiện tại không đúng.");

            user.ChangePassword(passwords.Hash(next));
            await users.UpdateAsync(user, token);
            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, userId, ip, "staff.change_password",
                "staff", userId, null, null, null), token);
            return Result.Success();
        }, ct);
    }
}
