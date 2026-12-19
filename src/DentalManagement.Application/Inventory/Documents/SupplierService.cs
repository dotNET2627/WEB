using System.Net.Mail;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Inventory;

namespace DentalManagement.Application.Inventory.Documents;

public sealed record SaveSupplierRequest(string? Name, string? Phone, string? Email, string? Address, string? Note, bool IsActive = true);

public sealed class SupplierService(ISupplierRepository suppliers, IInventoryItemRepository items,
    ITransactionRunner transactions, IClock clock)
{
    public Task<PagedResult<Supplier>> ListAsync(Guid clinic, string? search, bool activeOnly, PagedQuery page, CancellationToken ct) =>
        suppliers.ListAsync(clinic, search, activeOnly, page, ct);

    public async Task<Result<Supplier>> SaveAsync(Guid clinic, Guid? id, SaveSupplierRequest request, CancellationToken ct)
    {
        var name = request.Name?.Trim();
        var email = Text(request.Email);
        if (string.IsNullOrEmpty(name) || name.Length > 200 ||
            request.Phone?.Length > 40 || request.Address?.Length > 300 || request.Note?.Length > 1000 ||
            email?.Length > 254 || (email is not null && (!MailAddress.TryCreate(email, out var mail) || mail.Address != email)))
            return Result<Supplier>.Failure("supplier.invalid", "Kiểm tra tên, email và độ dài thông tin nhà cung cấp.");

        var now = clock.UtcNow;
        var current = id.HasValue ? await suppliers.GetAsync(clinic, id.Value, ct) : null;
        if (id.HasValue && current is null)
            return Result<Supplier>.Failure("supplier.not_found", "Không tìm thấy nhà cung cấp tại chi nhánh.");
        var supplier = new Supplier(id ?? Guid.NewGuid(), clinic, name, Text(request.Phone), email,
            Text(request.Address), Text(request.Note), request.IsActive, current?.CreatedAt ?? now, now);
        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                await suppliers.SaveAsync(supplier, !id.HasValue, token);
                if (current is not null && !string.Equals(current.Name.Trim(), supplier.Name, StringComparison.Ordinal))
                {
                    var oldName = current.Name.Trim();
                    foreach (var item in await items.ListByClinicAsync(clinic, null, token))
                    {
                        if (!string.Equals(item.Company?.Trim(), oldName, StringComparison.OrdinalIgnoreCase)) continue;
                        item.SetCompany(supplier.Name);
                        await items.ReplaceAsync(item, token);
                    }
                }
                return Result<Supplier>.Success(supplier);
            }, ct);
        }
        catch (DuplicateStockRecordException)
        {
            return Result<Supplier>.Failure("supplier.duplicate", "Chi nhánh đã có nhà cung cấp cùng tên.");
        }
    }

    internal static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
