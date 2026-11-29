using System.Security.Cryptography;
using System.Text.Json;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Batches.ConsumeStockFefo;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Inventory;

namespace DentalManagement.Application.Inventory.Documents;

public sealed record ReceiptLine(Guid ItemId, string? BatchNumber, DateOnly ExpirationDate, int Quantity, decimal UnitCost);
public sealed record StockCountLine(Guid BatchId, int ExpectedQuantity, int CountedQuantity);
public sealed record TransferLine(Guid ItemId, int Quantity);
public sealed record IssueLine(Guid ItemId, int Quantity, Guid? BatchId);
public sealed record StockReceiptRequest(Guid RequestId, Guid? SupplierId, string? ExternalReference, string? Note, IReadOnlyList<ReceiptLine>? Lines);
public sealed record StockCountRequest(Guid RequestId, string? Note, IReadOnlyList<StockCountLine>? Lines);
public sealed record StockTransferRequest(Guid RequestId, Guid DestinationClinicId, string? Note, IReadOnlyList<TransferLine>? Lines);
public sealed record StockIssueRequest(Guid RequestId, StockIssuePurpose? Purpose, string? Note, IReadOnlyList<IssueLine>? Lines);
public sealed record TransferDestination(Guid Id, string Name);

public sealed class StockDocumentsService(
    IStockDocumentRepository documents, ISupplierRepository suppliers, IInventoryItemRepository items,
    IInventoryBatchRepository batches, IInventoryTransactionRepository ledger, IClinicRepository clinics,
    ConsumeStockFefoHandler fefo, IClock clock, ITransactionRunner transactions)
{
    public Task<PagedResult<StockDocument>> ListAsync(Guid clinic, StockDocumentKind? kind, PagedQuery page, CancellationToken ct) =>
        documents.ListAsync(clinic, kind, page, ct);

    public async Task<StockDocument?> GetAsync(Guid clinic, Guid id, CancellationToken ct) =>
        await documents.GetAsync(id, ct) is { } doc && (doc.ClinicId == clinic || doc.DestinationClinicId == clinic) ? doc : null;

    public async Task<IReadOnlyList<TransferDestination>> ListDestinationsAsync(Guid clinic, CancellationToken ct) =>
        (await clinics.GetAllAsync(activeOnly: true, ct)).Where(other => other.Id != clinic)
            .OrderBy(other => other.Name).Select(other => new TransferDestination(other.Id, other.Name)).ToArray();

    public Task<Result<StockDocument>> PostReceiptAsync(Guid clinic, Guid actor, StockReceiptRequest request, CancellationToken ct)
    {
        if (request.Lines is not { Count: > 0 and <= 50 } lines || request.ExternalReference?.Length > 100 ||
            lines.Any(line => line is null || line.ItemId == Guid.Empty || string.IsNullOrWhiteSpace(line.BatchNumber) ||
                line.BatchNumber.Length > 100 || line.ExpirationDate == DateOnly.MinValue || line.Quantity < 1 ||
                line.UnitCost is < 0 or > 1_000_000_000_000m))
            return Invalid("Kiểm tra mã lô, hạn dùng, số lượng và đơn giá của từng dòng nhập.");

        return PostAsync(clinic, actor, request.RequestId, StockDocumentKind.Receipt, request.Note, request, async (doc, token) =>
        {
            var supplier = request.SupplierId.HasValue ? await suppliers.GetAsync(clinic, request.SupplierId.Value, token) : null;
            if (request.SupplierId.HasValue && supplier is not { IsActive: true })
                throw Failure("supplier.not_found", "Không có nhà cung cấp đang hoạt động tại chi nhánh.");

            var posted = new List<StockDocumentLine>();
            foreach (var line in lines)
            {
                var item = await ActiveItemAsync(clinic, line.ItemId, token);
                var batch = Value(InventoryBatch.Create(clinic, item.Id, line.BatchNumber!, line.ExpirationDate, line.Quantity, line.UnitCost, doc.CreatedAt));
                await batches.AddAsync(batch, token);
                await RecordAsync(batch, InventoryTransactionType.Import, line.Quantity, doc, token);
                posted.Add(Snapshot(item, batch, line.Quantity));
            }
            return doc with { SupplierId = supplier?.Id, SupplierName = supplier?.Name,
                ExternalReference = SupplierService.Text(request.ExternalReference), Lines = posted };
        }, ct);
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

    public Task<Result<StockDocument>> PostIssueAsync(Guid clinic, Guid actor, StockIssueRequest request, CancellationToken ct)
    {
        var disposal = request.Purpose == StockIssuePurpose.Disposal;
        if (request.Purpose is not (StockIssuePurpose.Procedure or StockIssuePurpose.Disposal) ||
            request.Lines is not { Count: > 0 and <= 50 } lines ||
            string.IsNullOrWhiteSpace(request.Note) ||
            lines.Any(line => line is null || line.ItemId == Guid.Empty || line.Quantity < 1 ||
                (disposal ? line.BatchId is null || line.BatchId == Guid.Empty : line.BatchId.HasValue)) ||
            lines.Select(line => (line.ItemId, line.BatchId)).Distinct().Count() != lines.Count)
            return Invalid("Chọn mục đích xuất, điền lý do và số lượng. Khi xuất hủy, chọn lô cụ thể.");

        return PostAsync(clinic, actor, request.RequestId, StockDocumentKind.Issue, request.Note, request, async (doc, token) =>
        {
            var posted = new List<StockDocumentLine>();
            foreach (var line in lines)
            {
                if (!disposal)
                {
                    var item = await ActiveItemAsync(clinic, line.ItemId, token);
                    AddFefoLines(posted, await ConsumeAsync(item, line.Quantity, InventoryTransactionType.ProcedureExport, doc, token));
                    continue;
                }
                if (await batches.GetByIdAsync(line.BatchId!.Value, token) is not { } batch ||
                    batch.ClinicId != clinic || batch.InventoryItemId != line.ItemId)
                    throw Failure("inventory.batch_not_found", "Không tìm thấy lô cần xuất hủy tại chi nhánh.");
                if (await items.GetByIdAsync(line.ItemId, token) is not { } itemToDispose || itemToDispose.ClinicId != clinic)
                    throw Failure("inventory.item_not_found", "Không tìm thấy vật tư của lô cần xuất hủy.");
                var removed = batch.Consume(line.Quantity);
                if (removed.IsFailure)
                    throw Failure(removed.Error!.Code, $"Lô {batch.BatchNumber} không đủ tồn để xuất hủy.");
                await batches.ReplaceAsync(batch, token);
                await RecordAsync(batch, InventoryTransactionType.Disposal, line.Quantity, doc, token);
                posted.Add(Snapshot(itemToDispose, batch, line.Quantity));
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
            type, quantity, batch.UnitCost, doc.Number, doc.CloseReason ?? doc.Note, doc.ClosedAt ?? doc.CreatedAt)), ct);

    private async Task<IReadOnlyList<StockDocumentLine>> ConsumeAsync(InventoryItem item, int quantity,
        InventoryTransactionType type, StockDocument doc, CancellationToken ct)
    {
        var lines = Value(await fefo.ConsumeInTransactionAsync(new(doc.ClinicId, item.Id, quantity, type,
            doc.Number, doc.Note), ct));
        return lines.Select(line => new StockDocumentLine(item.Id, item.Code, item.Name, item.Unit, line.BatchId,
            line.BatchNumber, line.ExpirationDate, line.ConsumedQuantity, line.UnitCost)).ToArray();
    }

    private static void AddFefoLines(List<StockDocumentLine> posted, IEnumerable<StockDocumentLine> lines)
    {
        posted.AddRange(lines);
        if (posted.Count > 500)
            throw Failure("inventory.too_many_batches", "Mỗi phiếu tối đa 500 lô. Hãy tách thành nhiều phiếu.");
    }

    private static StockDocumentLine Snapshot(InventoryItem item, InventoryBatch batch, int quantity) =>
        new(item.Id, item.Code, item.Name, item.Unit, batch.Id, batch.BatchNumber, batch.ExpirationDate, quantity, batch.UnitCost);
    private static T Value<T>(Result<T> result) => result.IsSuccess ? result.Value! : throw Failure(result.Error!.Code, result.Error.Message);
    private static StockFailure Failure(string code, string message) => new(code, message);
    private static Task<Result<StockDocument>> Invalid(string message) =>
        Task.FromResult(Result<StockDocument>.Failure("inventory.invalid_document", message));
    private sealed class StockFailure(string code, string message) : Exception(message) { public string Code { get; } = code; }
}
