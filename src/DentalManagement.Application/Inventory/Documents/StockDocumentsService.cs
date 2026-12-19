using System.Security.Cryptography;
using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Batches.ConsumeStockFefo;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Financial;
using DentalManagement.Domain.Inventory;
using DentalManagement.Domain.Prescriptions;

namespace DentalManagement.Application.Inventory.Documents;

public sealed record ReceiptLine(Guid ItemId, string? BatchNumber, DateOnly ExpirationDate, int Quantity, decimal UnitCost);
public sealed record StockCountLine(Guid BatchId, int ExpectedQuantity, int CountedQuantity);
public sealed record TransferLine(Guid ItemId, int Quantity);
public sealed record IssueLine(Guid ItemId, int Quantity, Guid? BatchId,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    Guid? PrescriptionId = null);
public sealed record StockReceiptRequest(Guid RequestId, Guid? SupplierId, string? ExternalReference, string? Note,
    IReadOnlyList<ReceiptLine>? Lines, DateOnly? PostingDate = null, bool? Paid = null, string? ImageDataUrl = null);
public sealed record UpdateReceiptLine(Guid BatchId, int Quantity, decimal UnitCost);
public sealed record UpdateStockReceiptRequest(Guid? SupplierId, string? ExternalReference, string? Note,
    DateOnly? PostingDate, bool? Paid, IReadOnlyList<UpdateReceiptLine>? Lines = null);
public sealed record StockCountRequest(Guid RequestId, string? Note, IReadOnlyList<StockCountLine>? Lines);
public sealed record StockTransferRequest(Guid RequestId, Guid DestinationClinicId, string? Note, IReadOnlyList<TransferLine>? Lines);
public sealed record StockIssueRequest(Guid RequestId, StockIssuePurpose? Purpose, string? Note,
    IReadOnlyList<IssueLine>? Lines, DateOnly? PostingDate = null, string? ExternalReference = null, Guid? PatientId = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    string? ImageDataUrl = null);
public sealed record MaterialLot(Guid ItemId, string ItemCode, string ItemName, string Unit,
    Guid BatchId, string BatchNumber, int Available, decimal UnitCost, DateOnly ExpirationDate, DateOnly ReceivedDate);
public sealed record TransferDestination(Guid Id, string Name);
public sealed record IssuedMedicine(Guid ItemId, string Name, string Unit, long Quantity);
public sealed record PatientMedicineIssue(Guid Id, string Reference, DateOnly Date, IReadOnlyList<IssuedMedicine> Lines);

public sealed class StockDocumentsService(
    IStockDocumentRepository documents, ISupplierRepository suppliers, IInventoryItemRepository items,
    IInventoryBatchRepository batches, IInventoryTransactionRepository ledger, IClinicRepository clinics,
    ConsumeStockFefoHandler fefo, IClock clock, ITransactionRunner transactions,
    IPatientRepository patients, ICurrentUser user, IPrescriptionRepository prescriptions, IDoctorRepository doctors,
    IExpenseRepository expenses)
{
    private bool CanReadPatients => user.HasPermission(Security.DefaultPermissions.Patients.Read);
    private StockDocument Visible(StockDocument doc) =>
        CanReadPatients ? doc : doc with { PatientId = null, PatientName = null };

    // Read the original usage slips. No clinical orders or additional stock movements are created.
    public async Task<IReadOnlyList<PatientMedicineIssue>?> PatientMedicineIssuesAsync(
        Guid clinic, Guid patientId, CancellationToken ct)
    {
        if (await patients.GetByIdAsync(clinic, patientId, ct) is null) return null;
        var result = new Dictionary<Guid, PatientMedicineIssue>();
        for (var page = 1; ; page++)
        {
            var issues = await documents.ListAsync(clinic, StockDocumentKind.Issue, new(page, 100), ct, patientId);
            foreach (var doc in issues.Items.Where(d => d.IssuePurpose == StockIssuePurpose.Procedure))
            {
                var medicines = doc.Lines.Where(l => l.IsMedicine == true && !l.PrescriptionId.HasValue)
                    .GroupBy(l => new { l.ItemId, l.ItemName, l.Unit })
                    .Select(g => new IssuedMedicine(g.Key.ItemId, g.Key.ItemName, g.Key.Unit, g.Sum(l => (long)l.Quantity)))
                    .ToArray();
                if (medicines.Length == 0) continue;
                var date = doc.PostingDate ?? DateOnly.FromDateTime(doc.CreatedAt.ToOffset(TimeSpan.FromHours(7)).DateTime);
                result[doc.Id] = new(doc.Id, doc.ExternalReference ?? doc.Number, date, medicines);
            }
            if (issues.Items.Count == 0 || (long)page * issues.PageSize >= issues.TotalCount) break;
        }
        return result.Values.OrderByDescending(issue => issue.Date).ToArray();
    }

    public async Task<IReadOnlyList<MaterialLot>> MaterialLotsAsync(Guid clinic, CancellationToken ct, bool medicines = false)
    {
        var today = DateOnly.FromDateTime(clock.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        var materials = (await items.ListByClinicAsync(clinic, null, ct))
            .Where(i => i.IsActive && (i.Medicine is not null) == medicines);
        return (await batches.ListByClinicAsync(clinic, ct))
            .Where(b => b.QuantityOnHand > 0 && b.ExpirationDate >= today)
            .Join(materials, b => b.InventoryItemId, i => i.Id, (b, i) =>
                new MaterialLot(i.Id, i.Code, i.Name, i.Unit, b.Id, b.BatchNumber, b.QuantityOnHand,
                    b.UnitCost, b.ExpirationDate, DateOnly.FromDateTime(b.CreatedAt.ToOffset(TimeSpan.FromHours(7)).DateTime)))
            .OrderBy(l => l.ItemName).ThenBy(l => l.ExpirationDate).ThenBy(l => l.ReceivedDate).ToArray();
    }

    public async Task<PagedResult<StockDocument>> ListAsync(Guid clinic, StockDocumentKind? kind, PagedQuery page, CancellationToken ct, Guid? patientId = null)
    {
        var result = await documents.ListAsync(clinic, kind, page, ct, patientId);
        return result with { Items = result.Items.Select(Visible).ToArray() };
    }

    public async Task<StockDocument?> GetAsync(Guid clinic, Guid id, CancellationToken ct) =>
        await documents.GetAsync(id, ct) is { } doc && (doc.ClinicId == clinic || doc.DestinationClinicId == clinic) ? Visible(doc) : null;

    private bool InvalidDate(DateOnly? date) => date is { } value &&
        (value == DateOnly.MinValue || value > DateOnly.FromDateTime(clock.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime));

    private static bool ValidImage(string? value)
    {
        if (value is null) return true;
        if (value.Length > 2_796_240) return false;
        var parts = value.Split(',', 2);
        if (parts.Length != 2) return false;
        var bytes = new byte[2 * 1024 * 1024];
        if (!Convert.TryFromBase64String(parts[1], bytes, out var length) || length < 8) return false;
        return parts[0] switch
        {
            "data:image/jpeg;base64" => bytes.AsSpan().StartsWith(new byte[] { 255, 216, 255 }),
            "data:image/png;base64" => bytes.AsSpan().StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }),
            _ => false
        };
    }

    public async Task<IReadOnlyList<TransferDestination>> ListDestinationsAsync(Guid clinic, CancellationToken ct) =>
        (await clinics.GetAllAsync(activeOnly: true, ct)).Where(other => other.Id != clinic)
            .OrderBy(other => other.Name).Select(other => new TransferDestination(other.Id, other.Name)).ToArray();

    public Task<Result<StockDocument>> PostReceiptAsync(Guid clinic, Guid actor, StockReceiptRequest request, CancellationToken ct)
    {
        if (InvalidDate(request.PostingDate)) return Invalid("Ngày nhập không hợp lệ.");
        if (!ValidImage(request.ImageDataUrl)) return Invalid("Chọn ảnh PNG hoặc JPEG tối đa 2 MB.");
        if (request.Lines is not { Count: > 0 and <= 50 } lines || request.ExternalReference?.Length > 100 ||
            lines.Any(line => line is null || line.ItemId == Guid.Empty || string.IsNullOrWhiteSpace(line.BatchNumber) ||
                line.BatchNumber.Length > 100 || line.ExpirationDate == DateOnly.MinValue || line.Quantity < 1 ||
                line.UnitCost is < 0 or > 1_000_000_000_000m))
            return Invalid("Kiểm tra mã lô, hạn dùng, số lượng và đơn giá của từng dòng nhập.");
        var today = DateOnly.FromDateTime(clock.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        if (lines.Any(line => line.ExpirationDate < today))
            return Invalid("Hạn sử dụng của lô nhập đã hết hạn.");

        return PostAsync(clinic, actor, request.RequestId, StockDocumentKind.Receipt, request.Note, request, async (doc, token) =>
        {
            doc = doc with { PostingDate = request.PostingDate, Paid = request.Paid, ImageDataUrl = request.ImageDataUrl };
            var supplier = request.SupplierId.HasValue ? await suppliers.GetAsync(clinic, request.SupplierId.Value, token) : null;
            if (request.SupplierId.HasValue && supplier is not { IsActive: true })
                throw Failure("supplier.not_found", "Không có nhà cung cấp đang hoạt động tại chi nhánh.");

            var posted = new List<StockDocumentLine>();
            foreach (var line in lines)
            {
                var item = await ActiveItemAsync(clinic, line.ItemId, token);
                var batch = Value(InventoryBatch.Create(clinic, item.Id, line.BatchNumber!, line.ExpirationDate, line.Quantity, line.UnitCost, doc.EffectiveAt));
                await batches.AddAsync(batch, token);
                await RecordAsync(batch, InventoryTransactionType.Import, line.Quantity, doc, token);
                posted.Add(Snapshot(item, batch, line.Quantity));
            }
            var finalized = doc with { SupplierId = supplier?.Id, SupplierName = supplier?.Name,
                ExternalReference = SupplierService.Text(request.ExternalReference), Lines = posted };
            await SyncReceiptExpenseAsync(finalized, actor, token);
            return finalized;
        }, ct);
    }

    public Task<Result<StockDocument>> UpdateReceiptAsync(Guid clinic, Guid actor, Guid id, UpdateStockReceiptRequest request, CancellationToken ct)
    {
        if (InvalidDate(request.PostingDate)) return Invalid("Ngày nhập không hợp lệ.");
        if (request.ExternalReference?.Length > 100 || request.Note?.Length > 1000)
            return Invalid("Mã lô tối đa 100 ký tự và ghi chú tối đa 1000 ký tự.");
        if (request.Lines is not null && (request.Lines.Count == 0 || request.Lines.Any(l =>
            l is null || l.BatchId == Guid.Empty || l.Quantity < 1 || l.UnitCost is < 0 or > 1_000_000_000_000m) ||
            request.Lines.Select(l => l.BatchId).Distinct().Count() != request.Lines.Count))
            return Invalid("Kiểm tra số lượng và đơn giá của từng dòng nhập.");

        return RunAsync(async token =>
        {
            var document = await documents.GetAsync(id, token);
            if (document is null || document.Kind != StockDocumentKind.Receipt || document.ClinicId != clinic)
                throw Failure("inventory.document_not_found", "Không tìm thấy phiếu nhập kho tại chi nhánh.");
            if (document.Status != StockDocumentStatus.Posted)
                throw Failure("inventory.invalid_state", "Chỉ có thể chỉnh sửa phiếu nhập kho đang hiệu lực.");

            var supplier = request.SupplierId.HasValue ? await suppliers.GetAsync(clinic, request.SupplierId.Value, token) : null;
            if (request.SupplierId.HasValue && supplier is not { IsActive: true })
                throw Failure("supplier.not_found", "Không có nhà cung cấp đang hoạt động tại chi nhánh.");

            var updatedLines = document.Lines.ToList();
            if (request.Lines is not null)
            {
                if (request.Lines.Count != document.Lines.Count)
                    throw Failure("inventory.invalid_document", "Danh sách dòng điều chỉnh phải khớp với các lô của phiếu nhập.");
                var byBatch = request.Lines.ToDictionary(l => l.BatchId);
                for (var i = 0; i < updatedLines.Count; i++)
                {
                    var current = updatedLines[i];
                    if (!byBatch.TryGetValue(current.BatchId, out var edit))
                        throw Failure("inventory.invalid_document", $"Thiếu dòng điều chỉnh cho lô {current.BatchNumber}.");
                    var batch = await batches.GetByIdAsync(current.BatchId, token);
                    if (batch is null || batch.ClinicId != clinic)
                        throw Failure("inventory.batch_not_found", $"Không tìm thấy lô {current.BatchNumber} tại chi nhánh.");

                    var consumed = current.Quantity - batch.QuantityOnHand;
                    if (edit.Quantity < consumed)
                        throw Failure("inventory.receipt_in_use",
                            $"Lô {current.BatchNumber} đã xuất {consumed} {current.Unit}, không thể giảm số lượng nhập xuống {edit.Quantity}.");

                    var delta = edit.Quantity - current.Quantity;
                    var nextQty = batch.QuantityOnHand + delta;
                    if (delta != 0)
                        Check(batch.SetCount(nextQty));
                    if (edit.UnitCost != batch.UnitCost)
                        Check(batch.SetUnitCost(edit.UnitCost));
                    if (delta != 0 || edit.UnitCost != current.UnitCost)
                        await batches.ReplaceAsync(batch, token);

                    if (delta != 0)
                    {
                        await ledger.AddAsync(Value(InventoryTransaction.Create(
                            clinic,
                            current.ItemId,
                            batch.Id,
                            batch.BatchNumber,
                            delta > 0 ? InventoryTransactionType.CountIncrease : InventoryTransactionType.CountDecrease,
                            Math.Abs(delta),
                            edit.UnitCost,
                            document.Number,
                            "Điều chỉnh phiếu nhập kho",
                            clock.UtcNow)), token);
                    }

                    updatedLines[i] = current with { Quantity = edit.Quantity, UnitCost = edit.UnitCost };
                }
            }

            var updated = document with
            {
                SupplierId = supplier?.Id,
                SupplierName = supplier?.Name,
                ExternalReference = request.ExternalReference is not null
                    ? SupplierService.Text(request.ExternalReference)
                    : document.ExternalReference,
                Note = request.Note is not null ? SupplierService.Text(request.Note) : document.Note,
                PostingDate = request.PostingDate ?? document.PostingDate,
                Paid = request.Paid ?? document.Paid,
                Lines = updatedLines
            };

            await documents.UpdateAsync(updated, token);
            await SyncReceiptExpenseAsync(updated, actor, token);
            return updated;
        }, ct);
    }

    public Task<Result<StockDocument>> CancelReceiptAsync(Guid clinic, Guid actor, Guid id, string? reason, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason) || reason.Length > 1000)
            return Invalid("Nhập lý do hủy phiếu nhập kho, tối đa 1000 ký tự.");

        return RunAsync(async token =>
        {
            var document = await documents.GetAsync(id, token);
            if (document is null || document.Kind != StockDocumentKind.Receipt || document.ClinicId != clinic)
                throw Failure("inventory.document_not_found", "Không tìm thấy phiếu nhập kho tại chi nhánh.");

            if (document.Status == StockDocumentStatus.Cancelled)
            {
                await CancelReceiptExpenseAsync(clinic, id, token);
                return document;
            }
            if (document.Status != StockDocumentStatus.Posted)
                throw Failure("inventory.invalid_state", "Phiếu nhập kho không ở trạng thái có thể hủy.");

            var closedAt = clock.UtcNow;
            var cleanReason = SupplierService.Text(reason);
            foreach (var line in document.Lines)
            {
                var batch = await batches.GetByIdAsync(line.BatchId, token);
                if (batch is null || batch.ClinicId != clinic)
                    throw Failure("inventory.batch_not_found", $"Không tìm thấy lô {line.BatchNumber} tại chi nhánh.");
                if (batch.QuantityOnHand < line.Quantity)
                    throw Failure("inventory.receipt_in_use",
                        $"Lô {line.BatchNumber} đã có phát sinh xuất kho (còn {batch.QuantityOnHand}/{line.Quantity}), không thể hủy phiếu nhập.");

                Check(batch.SetCount(batch.QuantityOnHand - line.Quantity));
                await batches.ReplaceAsync(batch, token);
                await ledger.AddAsync(Value(InventoryTransaction.Create(
                    clinic,
                    line.ItemId,
                    batch.Id,
                    batch.BatchNumber,
                    InventoryTransactionType.CountDecrease,
                    line.Quantity,
                    line.UnitCost,
                    document.Number,
                    $"Hủy phiếu nhập kho: {cleanReason}",
                    closedAt)), token);
            }

            var cancelled = document with
            {
                Status = StockDocumentStatus.Cancelled,
                ClosedBy = actor,
                ClosedAt = closedAt,
                CloseReason = cleanReason
            };
            await documents.UpdateAsync(cancelled, token);
            await CancelReceiptExpenseAsync(clinic, id, token);
            return cancelled;
        }, ct);
    }

    private async Task SyncReceiptExpenseAsync(StockDocument receipt, Guid actor, CancellationToken ct)
    {
        var totalAmount = receipt.Lines.Sum(l => (decimal)l.Quantity * l.UnitCost);
        var existing = await expenses.GetBySourceAsync(receipt.ClinicId, ExpenseSourceType.StockReceipt, receipt.Id, ct);
        var paymentStatus = receipt.Paid == false ? ExpensePaymentStatus.Unpaid : ExpensePaymentStatus.Paid;
        var sourceRef = string.IsNullOrWhiteSpace(receipt.ExternalReference) ? receipt.Number : receipt.ExternalReference;
        var description = BuildReceiptExpenseDescription(receipt, sourceRef);

        if (existing is not null)
        {
            _ = existing.SyncFromStockReceipt(
                totalAmount,
                receipt.EffectiveAt,
                receipt.SupplierName,
                description,
                receipt.Number,
                sourceRef,
                paymentStatus);
            await expenses.ReplaceAsync(existing, ct);
            return;
        }

        if (totalAmount <= 0)
            return;

        var voucherNumber = await expenses.GenerateNextVoucherNumberAsync(receipt.ClinicId, receipt.EffectiveAt, ct);
        var expense = new Expense(
            Guid.NewGuid(),
            receipt.ClinicId,
            ExpenseCategory.Supplies,
            totalAmount,
            receipt.EffectiveAt,
            description,
            receipt.Number,
            actor,
            voucherNumber,
            receipt.SupplierName,
            "Cash",
            paymentStatus,
            ExpenseSourceType.StockReceipt,
            receipt.Id,
            sourceRef);
        await expenses.AddAsync(expense, ct);
    }

    private async Task CancelReceiptExpenseAsync(Guid clinicId, Guid receiptId, CancellationToken ct)
    {
        var existing = await expenses.GetBySourceAsync(clinicId, ExpenseSourceType.StockReceipt, receiptId, ct);
        if (existing is not null && existing.Status == ExpenseStatus.Active)
        {
            _ = existing.Cancel();
            await expenses.ReplaceAsync(existing, ct);
        }
    }

    private static string BuildReceiptExpenseDescription(StockDocument receipt, string sourceRef)
    {
        var baseText = $"Nhập kho {sourceRef} ({receipt.Lines.Count} mặt hàng)";
        if (string.IsNullOrWhiteSpace(receipt.Note))
            return baseText;
        var full = $"{baseText} - {receipt.Note.Trim()}";
        return full.Length <= 500 ? full : full[..500];
    }

    public Task<Result<StockDocument>> PostCountAsync(Guid clinic, Guid actor, StockCountRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Note) || request.Lines is not { Count: > 0 and <= 50 } lines ||
            lines.Any(line => line is null || line.BatchId == Guid.Empty || line.ExpectedQuantity < 0 || line.CountedQuantity < 0) ||
            lines.Select(line => line.BatchId).Distinct().Count() != lines.Count)
            return Invalid("Nhập lý do và số kiểm kê cho từng lô. Mỗi lô chỉ được chọn một lần.");

        return PostAsync(clinic, actor, request.RequestId, StockDocumentKind.Count, request.Note, request, async (doc, token) =>
        {
            var posted = new List<StockDocumentLine>();
            foreach (var line in lines)
            {
                if (await batches.GetByIdAsync(line.BatchId, token) is not { } batch || batch.ClinicId != clinic)
                    throw Failure("inventory.batch_not_found", "Không tìm thấy lô kiểm kê tại chi nhánh.");
                if (batch.QuantityOnHand != line.ExpectedQuantity)
                    throw Failure("inventory.stale_count", $"Tồn lô {batch.BatchNumber} đã thay đổi. Tải lại tồn kho trước khi ghi phiếu.");
                var item = await items.GetByIdAsync(batch.InventoryItemId, token);
                if (item is null || item.ClinicId != clinic)
                    throw Failure("inventory.item_not_found", "Không tìm thấy vật tư của lô kiểm kê.");

                var delta = line.CountedQuantity - line.ExpectedQuantity;
                if (delta != 0)
                {
                    _ = batch.SetCount(line.CountedQuantity);
                    await batches.ReplaceAsync(batch, token);
                    await RecordAsync(batch, delta > 0 ? InventoryTransactionType.CountIncrease : InventoryTransactionType.CountDecrease,
                        Math.Abs(delta), doc, token);
                }
                posted.Add(Snapshot(item, batch, line.CountedQuantity) with { PreviousQuantity = line.ExpectedQuantity });
            }
            return doc with { Lines = posted };
        }, ct);
    }

    public Task<Result<StockDocument>> ShipAsync(Guid clinic, Guid actor, StockTransferRequest request, CancellationToken ct)
    {
        if (request.DestinationClinicId == clinic || request.DestinationClinicId == Guid.Empty ||
            request.Lines is not { Count: > 0 and <= 50 } lines ||
            lines.Any(line => line is null || line.ItemId == Guid.Empty || line.Quantity < 1) ||
            lines.Select(line => line.ItemId).Distinct().Count() != lines.Count)
            return Invalid("Chọn chi nhánh nhận khác chi nhánh gửi. Mỗi mã vật tư chỉ được chọn một lần.");

        return PostAsync(clinic, actor, request.RequestId, StockDocumentKind.Transfer, request.Note, request, async (doc, token) =>
        {
            if (await clinics.GetByIdAsync(request.DestinationClinicId, token) is not { IsActive: true } destination)
                throw Failure("clinic.not_found", "Chi nhánh nhận không tồn tại hoặc đã ngừng hoạt động.");

            var destinationItems = (await items.ListByClinicAsync(destination.Id, null, token))
                .Where(item => item.IsActive).ToLookup(item => item.Code, StringComparer.Ordinal);
            var posted = new List<StockDocumentLine>();
            foreach (var line in lines)
            {
                var item = await ActiveItemAsync(clinic, line.ItemId, token);
                var matches = destinationItems[item.Code].Where(other => other.Unit == item.Unit).Take(2).ToArray();
                if (matches.Length != 1)
                    throw Failure("inventory.destination_item_unavailable", $"Chi nhánh nhận cần có một vật tư đang hoạt động với mã {item.Code} và đơn vị {item.Unit}.");
                var consumed = await ConsumeAsync(item, line.Quantity, InventoryTransactionType.TransferOut, doc, token);
                AddFefoLines(posted, consumed.Select(batch => batch with { DestinationItemId = matches[0].Id }));
            }
            return doc with { Status = StockDocumentStatus.InTransit, DestinationClinicId = destination.Id,
                DestinationClinicName = destination.Name, Lines = posted };
        }, ct);
    }

    // Runs inside the prescription transaction. The caller must abort on any failure.
    internal async Task<Result> SyncPrescriptionAsync(Prescription rx, Guid actor, CancellationToken ct)
    {
        var shared = rx.SharedIssueId.HasValue;
        var previous = await documents.GetAsync(rx.SharedIssueId ?? rx.Id, ct);
        if ((rx.StockPosted && previous is null) || (previous is not null &&
            (previous.ClinicId != rx.ClinicId || previous.PatientId != rx.PatientId ||
             previous.Kind != StockDocumentKind.Issue ||
             (shared ? previous.IssuePurpose != StockIssuePurpose.Procedure || previous.Status != StockDocumentStatus.Posted ||
                       !previous.Lines.Any(l => l.PrescriptionId == rx.Id)
                     : previous.IssuePurpose != StockIssuePurpose.Prescription || previous.ExternalReference != rx.Code))))
            return Result.Failure("inventory.conflict", "Phiếu kho không khớp với đơn thuốc. Vui lòng kiểm tra lại.");

        var at = clock.UtcNow;
        var clinic = await clinics.GetByIdAsync(rx.ClinicId, ct);
        var patient = await patients.GetByIdAsync(rx.ClinicId, rx.PatientId, ct);
        if (clinic is not { IsActive: true } || patient is null)
            return Result.Failure("prescription.not_found", "Không tìm thấy hồ sơ bệnh nhân tại chi nhánh.");

        var required = rx.Lines.Where(l => rx.Status != PrescriptionStatus.Cancelled && l.InventoryItemId.HasValue)
            .GroupBy(l => l.InventoryItemId!.Value).ToDictionary(g => g.Key, g => g.Sum(l => l.Quantity));
        var lines = new List<StockDocumentLine>();
        // Keep the original lots first. Only the difference changes physical stock.
        if (previous?.Status == StockDocumentStatus.Posted)
        {
            foreach (var line in previous.Lines.Where(l => !shared || l.PrescriptionId == rx.Id))
            {
                var need = required.GetValueOrDefault(line.ItemId);
                var keep = Math.Min(need, line.Quantity);
                if (keep > 0)
                {
                    if (rx.Lines.Any(l => l.InventoryItemId == line.ItemId && l.Unit != line.Unit))
                        return Result.Failure("inventory.unit_changed", "Đơn vị tính của thuốc đã thay đổi.");
                    lines.Add(line with { Quantity = keep });
                    required[line.ItemId] -= keep;
                }
                var returned = line.Quantity - keep;
                if (returned == 0) continue;
                if (await batches.GetByIdAsync(line.BatchId, ct) is not { } batch || batch.ClinicId != rx.ClinicId ||
                    batch.InventoryItemId != line.ItemId || (long)batch.QuantityOnHand + returned > int.MaxValue)
                    return Result.Failure("inventory.return_conflict", $"Không thể hoàn thuốc vào lô {line.BatchNumber}.");
                _ = batch.SetCount(batch.QuantityOnHand + returned);
                await batches.ReplaceAsync(batch, ct);
                await ledger.AddAsync(InventoryTransaction.Create(rx.ClinicId, line.ItemId, batch.Id, batch.BatchNumber,
                    InventoryTransactionType.PrescriptionReturn, returned, batch.UnitCost, rx.Code,
                    rx.Status == PrescriptionStatus.Cancelled ? "Hủy đơn thuốc" : "Điều chỉnh đơn thuốc", at).Value!, ct);
            }
        }

        foreach (var (itemId, quantity) in required)
        {
            if (quantity == 0) continue;
            var item = await items.GetByIdAsync(itemId, ct);
            if (item is null || item.ClinicId != rx.ClinicId || !item.IsActive ||
                rx.Lines.Any(l => l.InventoryItemId == itemId && l.Unit != item.Unit))
                return Result.Failure("prescription.inventory_item_unavailable",
                    "Thuốc trong đơn đã ngừng sử dụng, đổi đơn vị tính hoặc không còn thuộc kho chi nhánh.");
            var consumed = await fefo.ConsumeInTransactionAsync(new(rx.ClinicId, itemId, quantity,
                InventoryTransactionType.PrescriptionDispense, rx.Code), ct, at);
            if (consumed.IsFailure)
                return Result.Failure(consumed.Error!.Code, $"{item.Name}: {consumed.Error.Message}");
            lines.AddRange(ToLines(item, consumed.Value!));
        }

        var posted = lines.Count > 0;
        if (shared && previous is not null)
        {
            // Preserve the other orders, direct sales and supplies on the same slip.
            var combined = previous.Lines.Where(l => l.PrescriptionId != rx.Id)
                .Concat(lines.GroupBy(l => l.BatchId).Select(group =>
                    group.First() with { PrescriptionId = rx.Id, Quantity = group.Sum(l => l.Quantity) })).ToArray();
            await documents.UpdateAsync(combined.Length > 0
                ? previous with { Lines = combined, ExternalReference = LotReference(combined) }
                : previous with { Status = StockDocumentStatus.Cancelled, ClosedBy = actor, ClosedAt = at,
                    CloseReason = "Đã hoàn thuốc vào kho" }, ct);
            rx.SetStockPosted(posted, previous.Id);
            return Result.Success();
        }

        var doc = new StockDocument(rx.Id, rx.ClinicId, clinic.Name, StockDocumentKind.Issue,
            posted ? StockDocumentStatus.Posted : StockDocumentStatus.Cancelled, null, null, null, null,
            rx.Code, "Cấp thuốc theo đơn", previous?.CreatedBy ?? actor, previous?.CreatedAt ?? at,
            posted ? null : actor, posted ? null : at, posted ? null : "Đã hoàn thuốc vào kho",
            posted ? lines.GroupBy(l => l.BatchId).Select(g => g.First() with { Quantity = g.Sum(l => l.Quantity) }).ToArray()
                : previous?.Lines ?? [], StockIssuePurpose.Prescription,
            PatientId: patient.Id, PatientName: patient.FullName);
        try
        {
            if (previous is null) await documents.AddAsync(doc, rx.Code, ct);
            await documents.UpdateAsync(doc, ct);
            rx.SetStockPosted(posted);
            return Result.Success();
        }
        catch (DuplicateStockRecordException)
        {
            return Result.Failure("inventory.duplicate_request", "Đã có phiếu kho trùng mã. Vui lòng kiểm tra lại.");
        }
    }

    private static string LotReference(IEnumerable<StockDocumentLine> lines)
    {
        var batches = lines.Select(l => l.BatchNumber).Distinct().ToArray();
        var value = string.Join(", ", batches);
        return value.Length <= 100 ? value : $"{batches.Length} lô";
    }

    private async Task LinkOrdersAsync(StockDocument doc, IReadOnlyList<StockDocumentLine> posted, CancellationToken ct)
    {
        if (doc.PatientId is not { } patientId || !user.HasPermission(Security.DefaultPermissions.Prescriptions.Read))
            throw Failure("inventory.invalid_state", "Không có quyền xem đơn thuốc của bệnh nhân.");
        var doctor = user.HasPermission(Security.DefaultPermissions.Prescriptions.Create)
            ? await doctors.GetByUserIdAsync(doc.CreatedBy, ct) : null;
        var doctorId = doctor?.IsAssignedTo(doc.ClinicId) == true ? doctor.Id : (Guid?)null;
        foreach (var group in posted.Where(l => l.PrescriptionId.HasValue).GroupBy(l => l.PrescriptionId!.Value))
        {
            var rx = await prescriptions.GetAsync(doc.ClinicId, patientId, group.Key, ct);
            if (rx is null || rx.StockPosted || (rx.Status == PrescriptionStatus.Issued
                    ? !user.HasPermission(Security.DefaultPermissions.Prescriptions.Dispense) || rx.Lines.Any(l => !l.InventoryItemId.HasValue)
                    : !rx.CanEditDraft(doc.CreatedBy, doctorId)))
                throw Failure("inventory.invalid_state", "Đơn thuốc không còn có thể xuất. Vui lòng tải lại hồ sơ.");

            var expected = rx.Lines.Where(l => l.InventoryItemId.HasValue)
                .GroupBy(l => (Id: l.InventoryItemId!.Value, l.Unit)).ToDictionary(g => g.Key, g => g.Sum(l => (long)l.Quantity));
            foreach (var item in group.GroupBy(l => (l.ItemId, l.Unit)))
                if (!expected.Remove(item.Key, out var required) || required != item.Sum(l => (long)l.Quantity))
                    throw Failure("inventory.stale_count", "Thuốc hoặc số lượng đã thay đổi. Vui lòng tải lại đơn.");
            if (expected.Count > 0)
                throw Failure("inventory.stale_count", "Phiếu xuất thiếu thuốc trong đơn. Vui lòng tải lại đơn.");

            if (rx.Status == PrescriptionStatus.Issued && rx.Dispense(doc.CreatedBy, clock.UtcNow).IsFailure)
                throw Failure("inventory.invalid_state", "Không thể cấp thuốc cho đơn này.");
            rx.SetStockPosted(true, doc.Id);
            await prescriptions.ReplaceAsync(rx, ct);
        }
    }

    public Task<Result<StockDocument>> PostIssueAsync(Guid clinic, Guid actor, StockIssueRequest request, CancellationToken ct)
    {
        var disposal = request.Purpose == StockIssuePurpose.Disposal;
        var byLot = !disposal && request.Lines?.Any(l => l?.BatchId is not null) == true;
        if (byLot && (request.PostingDate is null || string.IsNullOrWhiteSpace(request.ExternalReference) ||
            (request.Lines!.Any(l => l?.PrescriptionId is not null) && request.PatientId is null)))
            return Invalid("Chọn bệnh nhân, nhập lô xuất và ngày xuất.");
        if (!ValidImage(request.ImageDataUrl)) return Invalid("Chọn ảnh PNG hoặc JPEG tối đa 2 MB.");
        if (InvalidDate(request.PostingDate) || request.ExternalReference?.Length > 100)
            return Invalid("Ngày hoặc mã lô xuất không hợp lệ.");
        if (request.PatientId.HasValue && (disposal || !CanReadPatients))
            return Invalid("Không thể chọn bệnh nhân cho phiếu này.");
        if (request.Purpose is not (StockIssuePurpose.Procedure or StockIssuePurpose.Disposal) ||
            request.Lines is not { Count: > 0 and <= 500 } lines ||
            lines.Count(l => l?.PrescriptionId is null) > 50 ||
            string.IsNullOrWhiteSpace(request.Note) ||
            lines.Any(line => line is null || line.ItemId == Guid.Empty || line.Quantity < 1 ||
                ((disposal || byLot) && (line.BatchId is null || line.BatchId == Guid.Empty))) ||
            (!byLot && lines.Any(l => l.PrescriptionId.HasValue)) ||
            lines.Select(line => (line.ItemId, line.BatchId, line.PrescriptionId)).Distinct().Count() != lines.Count)
            return Invalid("Chọn mục đích xuất, điền lý do và số lượng. Khi xuất hủy, chọn lô cụ thể.");

        return PostAsync(clinic, actor, request.RequestId, StockDocumentKind.Issue, request.Note, request, async (doc, token) =>
        {
            doc = doc with { PostingDate = request.PostingDate, ExternalReference = SupplierService.Text(request.ExternalReference),
                ImageDataUrl = request.ImageDataUrl };
            if (request.PatientId is { } patientId)
            {
                var patient = await patients.GetByIdAsync(clinic, patientId, token)
                    ?? throw Failure("inventory.patient_not_found", "Không tìm thấy bệnh nhân tại chi nhánh.");
                doc = doc with { PatientId = patientId, PatientName = patient.FullName };
            }
            var posted = new List<StockDocumentLine>();
            foreach (var line in lines)
            {
                if (!disposal && !byLot)
                {
                    var item = await ActiveItemAsync(clinic, line.ItemId, token);
                    AddFefoLines(posted, await ConsumeAsync(item, line.Quantity, InventoryTransactionType.ProcedureExport, doc, token));
                    continue;
                }
                if (await batches.GetByIdAsync(line.BatchId!.Value, token) is not { } batch ||
                    batch.ClinicId != clinic || batch.InventoryItemId != line.ItemId)
                    throw Failure("inventory.batch_not_found", "Không tìm thấy lô của vật tư tại chi nhánh.");
                if (await items.GetByIdAsync(line.ItemId, token) is not { } material || material.ClinicId != clinic)
                    throw Failure("inventory.item_not_found", "Không tìm thấy vật tư của lô đã chọn.");
                if (byLot && !material.IsActive)
                    throw Failure("inventory.invalid_item", "Chỉ được chọn thuốc, dụng cụ và vật liệu đang hoạt động.");
                if (byLot && batch.ExpirationDate < DateOnly.FromDateTime(doc.CreatedAt.ToOffset(TimeSpan.FromHours(7)).DateTime))
                    throw Failure("inventory.expired", $"Lô {batch.BatchNumber} đã hết hạn.");
                if (doc.PostingDate.HasValue && batch.CreatedAt >= doc.EffectiveAt.AddDays(1))
                    throw Failure("inventory.invalid_date", "Ngày xuất không thể trước ngày nhập lô.");
                var removed = batch.Consume(line.Quantity);
                if (removed.IsFailure)
                    throw Failure(removed.Error!.Code, $"Lô {batch.BatchNumber} chỉ còn {batch.QuantityOnHand} {material.Unit}.");
                await batches.ReplaceAsync(batch, token);
                var transactionType = line.PrescriptionId.HasValue ? InventoryTransactionType.PrescriptionDispense :
                    disposal ? InventoryTransactionType.Disposal : InventoryTransactionType.ProcedureExport;
                await RecordAsync(batch, transactionType, line.Quantity, doc, token);
                posted.Add(Snapshot(material, batch, line.Quantity) with { PrescriptionId = line.PrescriptionId });
            }
            if (posted.Any(l => l.PrescriptionId.HasValue))
            {
                await LinkOrdersAsync(doc, posted, token);
                doc = doc with { ExternalReference = LotReference(posted) };
            }
            return doc with { IssuePurpose = request.Purpose, Lines = posted };
        }, ct);
    }

    public Task<Result<StockDocument>> CloseTransferAsync(Guid clinic, Guid actor, Guid id, bool receive, string? reason, CancellationToken ct)
    {
        if (!receive && string.IsNullOrWhiteSpace(reason) || reason?.Length > 1000)
            return Invalid("Nhập lý do hoàn kho, tối đa 1000 ký tự.");

        return RunAsync(async token =>
        {
            var document = await documents.GetAsync(id, token);
            if (document is null || document.Kind != StockDocumentKind.Transfer ||
                (receive ? document.DestinationClinicId : document.ClinicId) != clinic)
                throw Failure("inventory.document_not_found", "Không tìm thấy phiếu điều chuyển tại chi nhánh.");

            var status = receive ? StockDocumentStatus.Received : StockDocumentStatus.Cancelled;
            if (document.Status == status) return document;
            if (document.Status != StockDocumentStatus.InTransit)
                throw Failure("inventory.invalid_state", "Phiếu điều chuyển đã kết thúc.");

            var closing = document with { Status = status, ClosedBy = actor, ClosedAt = clock.UtcNow,
                CloseReason = SupplierService.Text(reason) };
            var result = new List<StockDocumentLine>();
            foreach (var line in document.Lines)
            {
                if (receive)
                {
                    var item = await ActiveItemAsync(clinic, line.DestinationItemId!.Value, token);
                    if (item.Code != line.ItemCode || item.Unit != line.Unit)
                        throw Failure("inventory.destination_item_unavailable", $"Mã hoặc đơn vị của {line.ItemCode} tại kho nhận đã thay đổi.");
                    var batch = Value(InventoryBatch.Create(clinic, item.Id, line.BatchNumber, line.ExpirationDate,
                        line.Quantity, line.UnitCost, closing.ClosedAt!.Value));
                    await batches.AddAsync(batch, token);
                    await RecordAsync(batch, InventoryTransactionType.TransferIn, line.Quantity, closing, token);
                    result.Add(line with { DestinationBatchId = batch.Id });
                }
                else
                {
                    if (await batches.GetByIdAsync(line.BatchId, token) is not { } batch || batch.ClinicId != clinic ||
                        batch.InventoryItemId != line.ItemId || (long)batch.QuantityOnHand + line.Quantity > int.MaxValue)
                        throw Failure("inventory.return_conflict", $"Không thể hoàn số lượng vào lô gốc {line.BatchNumber}.");
                    _ = batch.SetCount(batch.QuantityOnHand + line.Quantity);
                    await batches.ReplaceAsync(batch, token);
                    await RecordAsync(batch, InventoryTransactionType.TransferReturn, line.Quantity, closing, token);
                    result.Add(line);
                }
            }
            closing = closing with { Lines = result };
            await documents.UpdateAsync(closing, token);
            return closing;
        }, ct);
    }

    private async Task<Result<StockDocument>> PostAsync<T>(Guid clinic, Guid actor, Guid id, StockDocumentKind kind,
        string? note, T request, Func<StockDocument, CancellationToken, Task<StockDocument>> apply, CancellationToken ct)
    {
        if (id == Guid.Empty || note?.Length > 1000)
            return await Invalid("Mã yêu cầu và ghi chú phiếu kho không hợp lệ.");
        var fingerprint = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(request)));

        async Task<StockDocument?> FindExistingAsync(CancellationToken token)
        {
            var existing = await documents.GetAsync(id, token);
            if (existing is null) return null;
            if (existing.ClinicId != clinic || existing.Kind != kind || await documents.GetFingerprintAsync(id, token) != fingerprint)
                throw Failure("inventory.duplicate_request", "Mã yêu cầu đã được dùng cho phiếu khác.");
            return existing;
        }

        try
        {
            return await RunAsync(async token =>
            {
                if (await FindExistingAsync(token) is { } prior) return prior;
                if (await clinics.GetByIdAsync(clinic, token) is not { IsActive: true } source)
                    throw Failure("clinic.not_found", "Không tìm thấy chi nhánh đang hoạt động.");
                var document = new StockDocument(id, clinic, source.Name, kind, StockDocumentStatus.Posted,
                    null, null, null, null, null, SupplierService.Text(note), actor, clock.UtcNow, null, null, null, []);
                // Claim the ID before stock writes. The placeholder and actions commit together.
                await documents.AddAsync(document, fingerprint, token);
                var posted = await apply(document, token);
                await documents.UpdateAsync(posted, token);
                return posted;
            }, ct);
        }
        catch (DuplicateStockRecordException)
        {
            try
            {
                if (await FindExistingAsync(ct) is { } prior) return Result<StockDocument>.Success(prior);
                return Result<StockDocument>.Failure("inventory.duplicate_request", "Mã yêu cầu đã được sử dụng.");
            }
            catch (StockFailure error)
            {
                return Result<StockDocument>.Failure(error.Code, error.Message);
            }
        }
    }

    private async Task<Result<StockDocument>> RunAsync(Func<CancellationToken, Task<StockDocument>> work, CancellationToken ct)
    {
        try { return Result<StockDocument>.Success(await transactions.ExecuteAsync(work, ct)); }
        catch (StockFailure error) { return Result<StockDocument>.Failure(error.Code, error.Message); }
    }

    private async Task<InventoryItem> ActiveItemAsync(Guid clinic, Guid itemId, CancellationToken ct) =>
        await items.GetByIdAsync(itemId, ct) is { IsActive: true } item && item.ClinicId == clinic
            ? item : throw Failure("inventory.item_not_found", "Không tìm thấy vật tư đang hoạt động tại chi nhánh.");

    private Task RecordAsync(InventoryBatch batch, InventoryTransactionType type, int quantity, StockDocument doc, CancellationToken ct) =>
        ledger.AddAsync(Value(InventoryTransaction.Create(batch.ClinicId, batch.InventoryItemId, batch.Id, batch.BatchNumber,
            type, quantity, batch.UnitCost, doc.Number, doc.CloseReason ?? doc.Note, doc.ClosedAt ?? doc.EffectiveAt)), ct);

    private async Task<IReadOnlyList<StockDocumentLine>> ConsumeAsync(InventoryItem item, int quantity,
        InventoryTransactionType type, StockDocument doc, CancellationToken ct)
    {
        var lines = Value(await fefo.ConsumeInTransactionAsync(new(doc.ClinicId, item.Id, quantity, type,
            doc.Number, doc.Note), ct, doc.PostingDate.HasValue ? doc.EffectiveAt : null));
        return ToLines(item, lines);
    }

    private static StockDocumentLine[] ToLines(InventoryItem item, IEnumerable<BatchConsumptionResultDto> lines) =>
        lines.Select(line => new StockDocumentLine(item.Id, item.Code, item.Name, item.Unit, line.BatchId,
            line.BatchNumber, line.ExpirationDate, line.ConsumedQuantity, line.UnitCost, IsMedicine: item.Medicine is not null)).ToArray();

    private static void AddFefoLines(List<StockDocumentLine> posted, IEnumerable<StockDocumentLine> lines)
    {
        posted.AddRange(lines);
        if (posted.Count > 500)
            throw Failure("inventory.too_many_batches", "Mỗi phiếu tối đa 500 lô. Hãy tách thành nhiều phiếu.");
    }

    private static StockDocumentLine Snapshot(InventoryItem item, InventoryBatch batch, int quantity) =>
        new(item.Id, item.Code, item.Name, item.Unit, batch.Id, batch.BatchNumber, batch.ExpirationDate, quantity, batch.UnitCost,
            IsMedicine: item.Medicine is not null);
    private static T Value<T>(Result<T> result) => result.IsSuccess ? result.Value! : throw Failure(result.Error!.Code, result.Error.Message);
    private static void Check(Result result) { if (result.IsFailure) throw Failure(result.Error!.Code, result.Error.Message); }
    private static StockFailure Failure(string code, string message) => new(code, message);
    private static Task<Result<StockDocument>> Invalid(string message) =>
        Task.FromResult(Result<StockDocument>.Failure("inventory.invalid_document", message));
    private sealed class StockFailure(string code, string message) : Exception(message) { public string Code { get; } = code; }
}
