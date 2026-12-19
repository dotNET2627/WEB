using System.Text.RegularExpressions;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Administration;

public sealed record EmployeeProfile(
    Guid Id, Guid ClinicId, string FullName, string Position, string? Phone, string? Address,
    DateOnly? StartDate, string? Notes, bool IsActive, DateTimeOffset CreatedAt);

public sealed record SaveEmployee(
    string? FullName, string? Position, string? Phone, string? Address,
    DateOnly? StartDate, string? Notes, bool IsActive);

public interface IEmployeeRepository
{
    Task<PagedResult<EmployeeProfile>> ListAsync(Guid clinicId, PagedQuery page, string? search, bool? active, CancellationToken ct);
    Task<EmployeeProfile?> FindAsync(Guid clinicId, Guid id, CancellationToken ct);
    Task AddAsync(EmployeeProfile employee, CancellationToken ct);
    Task UpdateAsync(EmployeeProfile employee, CancellationToken ct);
}

public sealed class EmployeeDirectory(
    IEmployeeRepository employees, ICurrentUser current, IClock clock,
    ITransactionRunner transactions, IAuditRepository audits)
{
    public Task<PagedResult<EmployeeProfile>> ListAsync(PagedQuery page, string? search, bool? active, CancellationToken ct) =>
        employees.ListAsync(current.ClinicId!.Value, page, search?.Trim(), active, ct);

    public Task<Result> SaveAsync(Guid? id, SaveEmployee request, string? ip, CancellationToken ct)
    {
        var name = Clean(request.FullName);
        var position = Clean(request.Position);
        var phone = Clean(request.Phone);
        if (name is null or { Length: > 120 } || position is null or { Length: > 80 } ||
            request.Address?.Length > 250 || request.Notes?.Length > 500)
            return Task.FromResult(Result.Failure("employee.invalid", "Kiểm tra họ tên, chức vụ và độ dài thông tin nhân viên."));

        if (phone is not null)
        {
            if (phone.Length > 30)
                return Task.FromResult(Result.Failure("employee.phone", "Số điện thoại quá dài."));
            phone = Regex.Replace(phone, @"[\s().-]", "");
            if (!Regex.IsMatch(phone, @"^\+?[0-9]{8,15}$"))
                return Task.FromResult(Result.Failure("employee.phone", "Số điện thoại cần có từ 8 đến 15 chữ số."));
        }

        var clinicId = current.ClinicId!.Value;
        return transactions.ExecuteAsync(async token =>
        {
            var previous = id.HasValue ? await employees.FindAsync(clinicId, id.Value, token) : null;
            if (id.HasValue && previous is null)
                return Result.Failure("employee.not_found", "Không tìm thấy nhân viên trong chi nhánh này.");

            var employee = new EmployeeProfile(id ?? Guid.NewGuid(), clinicId, name, position, phone,
                Clean(request.Address), request.StartDate, Clean(request.Notes), request.IsActive, previous?.CreatedAt ?? clock.UtcNow);
            if (previous == employee) return Result.Success();
            if (previous is null) await employees.AddAsync(employee, token);
            else await employees.UpdateAsync(employee, token);

            var operation = previous is null ? "employee.create" : "employee.update";
            await audits.AppendAsync(new AuditEntry(Guid.NewGuid(), clock.UtcNow, current.UserId!.Value, ip,
                operation, "employee", employee.Id, null, null, null, clinicId)
                { EntityName = $"{name} · {position}" }, token);
            return Result.Success();
        }, ct);
    }

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
}
