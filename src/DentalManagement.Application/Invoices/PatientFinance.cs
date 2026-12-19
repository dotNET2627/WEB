using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices.VietQr;
using DentalManagement.Application.Patients;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Treatments;

namespace DentalManagement.Application.Invoices;

public sealed record FinanceLine(string Key, string Description, string? Tooth, int Quantity, decimal UnitPrice,
    decimal Total, decimal Paid, string? Doctor, string? Note, Guid? ServiceId, Guid? DoctorId = null, bool PaidConfirmed = false);
public sealed record FinanceGroup(string Title, DateTimeOffset Date, Guid? InvoiceId, bool Estimated, List<FinanceLine> Lines);
public sealed record ReceiptRow(Guid Id, DateTimeOffset PaidAt, decimal Amount, string Method, string? Source,
    string? Collector, string? Note, bool HasImage, IEnumerable<ReceiptItem> Items, string Version, string? LockedReason,
    IReadOnlyList<ReceiptItem>? SuggestedItems = null, decimal UnallocatedAmount = 0);
public sealed record EditReceipt(DateOnly Date, decimal Amount, string Method, string? Source,
    string? Note, List<ReceiptItem> Items, string? Image = null, bool RemoveImage = false, bool Unallocate = false);
public sealed record ReceiptItem(string Key, decimal Amount, string? Note, Guid? DoctorId = null,
    decimal? CatalogPrice = null, string? DoctorName = null);
public sealed record FinanceView(List<FinanceGroup> Groups, IEnumerable<ReceiptRow> Receipts, bool ReconcileTransfer);
public sealed record CollectReceipt(Guid RequestId, DateOnly Date, string Method, decimal Amount, string? Source,
    string? Note, List<ReceiptItem> Items, string? Image);
public sealed record ApplyPatientPayments(List<string> Keys);

public sealed class PatientFinance(IInvoiceRepository invoices, IPatientRepository patients,
    ITreatmentPlanRepository plans, ITreatmentStepRepository steps, IPatientDoctorDirectory doctors,
    IUserRepository users, ITransactionRunner tx, IClock clock, TransferReconciliationOptions transfers, IFileStorage files,
    IServiceRepository services, IAuditRepository audit)
{
    private sealed record Charge(Invoice Invoice, int Index, decimal Balance, bool New, Guid? DoctorId, bool PaidConfirmed);
    private sealed record Ledger(List<FinanceGroup> Groups, Dictionary<string, Charge> Charges, List<Invoice> Invoices);

    private static string Key(Invoice invoice, int index) => $"{invoice.Id:N}:{index}";

    private async Task<Ledger> Load(Guid clinic, Guid patient, CancellationToken ct, IReadOnlyList<Invoice>? existing = null)
    {
        var all = existing ?? await invoices.GetByClinicAsync(clinic, null, null, patient, ct);
        var active = all.Where(i => i.Status != InvoiceStatus.Cancelled).ToList();
        var groups = new List<FinanceGroup>();
        var charges = new Dictionary<string, Charge>();
        var details = new List<(TreatmentPlan Plan, TreatmentStep[] Steps)>();
        foreach (var plan in await plans.GetByPatientIdAsync(clinic, patient, ct))
        {
            if (plan.Status == TreatmentPlanStatus.Cancelled) continue;
            var rows = await steps.GetByTreatmentPlanIdAsync(clinic, plan.Id, ct);
            if (rows.Count > 0) details.Add((plan, rows.OrderBy(s => s.OrderIndex).ThenBy(s => s.Id).ToArray()));
        }
        var names = await doctors.GetNamesAsync(clinic,
            details.SelectMany(d => d.Steps.Select(s => s.DoctorId ?? d.Plan.DoctorId)).OfType<Guid>(), ct);
        var byStep = details.SelectMany(d => d.Steps.Select(s => (d.Plan, Step: s))).ToDictionary(x => x.Step.Id);
        var billed = active.SelectMany(i => i.Lines).Select(l => l.TreatmentStepId).OfType<Guid>().ToHashSet();

        // Legacy invoices did not store step IDs. Only associate a unique complete match, never just a service name.
        bool Matches(Invoice invoice, TreatmentStep[] items) =>
            !invoice.InvoiceNumber.StartsWith("DV-", StringComparison.Ordinal) &&
            !invoice.Payments.Any(p => p.Receipt?.Allocations.Any(a => a.CatalogSale) == true) &&
            invoice.Lines.Count == items.Length && invoice.Lines.Zip(items).All(pair =>
                pair.First.TreatmentStepId == null && pair.First.Quantity == 1 &&
                pair.First.ServiceId != null && pair.First.ServiceId == pair.Second.ServiceId &&
                pair.First.UnitPrice == pair.Second.Cost && pair.First.ToothNumber == pair.Second.ToothNumber);

        foreach (var invoice in active)
        {
            var candidates = details.Where(d => d.Steps.All(s => !billed.Contains(s.Id)) && Matches(invoice, d.Steps)).ToList();
            var legacy = candidates.Count == 1 && active.Count(i => Matches(i, candidates[0].Steps)) == 1
                ? candidates[0].Steps : [];
            var (net, paid, estimated) = InvoiceAllocation.Balances(invoice);
            var recorded = invoice.Payments.SelectMany(p => p.Receipt?.Allocations ?? [])
                .Where(a => a.DoctorName != null).GroupBy(a => a.LineIndex)
                .ToDictionary(g => g.Key, g => g.Last().DoctorName);
            var confirmed = invoice.Payments.SelectMany(p => p.Receipt?.Allocations.Where(a => a.Confirmed) ?? [])
                .GroupBy(a => a.LineIndex).ToDictionary(g => g.Key, g => g.Sum(a => a.Amount));
            var lines = new List<FinanceLine>();
            string? planName = null;
            for (int i = 0; i < invoice.Lines.Count; i++)
            {
                var line = invoice.Lines[i];
                var stepId = line.TreatmentStepId ?? legacy.ElementAtOrDefault(i)?.Id;
                var (plan, step) = byStep.GetValueOrDefault(stepId ?? Guid.Empty);
                if (step != null) billed.Add(step.Id);
                planName ??= plan?.Name;
                var key = Key(invoice, i);
                var doctorId = line.DoctorId ?? step?.DoctorId ?? plan?.DoctorId;
                var paidConfirmed = net[i] <= 0 || confirmed.GetValueOrDefault(i) >= net[i];
                lines.Add(new(key, line.Description, line.ToothNumber, line.Quantity, line.UnitPrice, net[i], paid[i],
                    recorded.GetValueOrDefault(i) ?? names.GetValueOrDefault(doctorId ?? Guid.Empty),
                    step?.Notes, line.ServiceId, doctorId, paidConfirmed));
                charges[key] = new(invoice, i, net[i] - paid[i], false, doctorId, paidConfirmed);
            }
            groups.Add(new(planName == null ? invoice.InvoiceNumber : $"{planName} · {invoice.InvoiceNumber}",
                invoice.IssuedAt, invoice.Id, estimated, lines));
        }

        // A first collection issues a real invoice for each selected, previously unbilled step.
        // The stable ID keeps the selection key unchanged and prevents concurrent duplicate issuance.
        foreach (var (plan, items) in details)
        {
            var net = InvoiceAllocation.NetAmounts(items.Select(s => s.Cost).ToArray(), plan.DiscountAmount);
            var lines = new List<FinanceLine>();
            for (int i = 0; i < items.Length; i++)
            {
                var step = items[i];
                if (billed.Contains(step.Id) || all.Any(inv => inv.Id == step.Id)) continue;
                var invoice = new Invoice(step.Id, patient, clinic, $"KH-{step.Id:N}"[..15], notes: plan.Name);
                invoice.AddLine(new(step.StepName, 1, step.Cost, step.ServiceId, step.ToothNumber, step.Id, step.DoctorId ?? plan.DoctorId));
                if (!string.IsNullOrWhiteSpace(plan.PromotionCode) && net[i] < step.Cost)
                    invoice.ApplyPromotion(plan.PromotionCode, step.Cost - net[i]);
                else
                    invoice.SetDiscount(step.Cost - net[i]);
                var key = Key(invoice, 0);
                var doctorId = step.DoctorId ?? plan.DoctorId;
                lines.Add(new(key, step.StepName, step.ToothNumber, 1, step.Cost, net[i], 0,
                    names.GetValueOrDefault(doctorId ?? Guid.Empty), step.Notes, step.ServiceId, doctorId, false));
                charges[key] = new(invoice, 0, net[i], true, doctorId, false);
            }
            if (lines.Count > 0) groups.Add(new(plan.Name, plan.StartDate, null, false, lines));
        }
        return new(groups, charges, active);
    }

    public async Task<FinanceView?> Read(Guid clinic, Guid patient, CancellationToken ct)
    {
        if (await patients.GetByIdAsync(clinic, patient, ct) is null) return null;
        var ledger = await Load(clinic, patient, ct);
        var payments = ledger.Invoices.SelectMany(inv => inv.Payments.Select(p => (Invoice: inv, Payment: p))).ToList();
        var unallocated = (await invoices.GetUnallocatedAsync(clinic, patient, null, ct)).ToDictionary(r => r.Id);
        var ids = payments.Select(p => p.Payment.Receipt?.CollectorId)
            .Concat(unallocated.Values.Select(r => r.Payment.Receipt?.CollectorId)).OfType<Guid>().Distinct().ToList();
        var staff = (await users.GetByIdsAsync(ids, ct)).ToDictionary(u => u.Id, u => u.FullName);
        // Only suggest the amounts already attributed to each line by the ledger for older cashier receipts.
        var legacy = ledger.Invoices.Where(i => i.Payments.Any(p => p.Receipt?.Allocations.Count is null or 0))
            .ToDictionary(i => i.Id, InvoiceAllocation.PaymentAllocations);
        var grouped = payments.ToLookup(p => p.Payment.Receipt?.ReceiptId ?? p.Payment.Id!.Value);
        var receipts = grouped.Select(g => g.Key).Union(unallocated.Keys).Select(id =>
        {
            var g = grouped[id];
            var extra = unallocated.GetValueOrDefault(id);
            var p = g.FirstOrDefault().Payment ?? extra!.Payment;
            var receipt = p.Receipt;
            var rows = g.SelectMany(x => x.Payment.Receipt?.Allocations.Select(a =>
                new ReceiptItem(Key(x.Invoice, a.LineIndex), a.Amount, a.Note, a.DoctorId, DoctorName: a.DoctorName)) ?? []);
            var invoice = g.FirstOrDefault().Invoice;
            List<ReceiptItem>? suggested = null;
            if (invoice != null && receipt?.Allocations.Count is null or 0 && p.Amount > 0 &&
                legacy[invoice.Id].TryGetValue(id, out var applied) && applied.Sum() == p.Amount)
                suggested = applied.Select((amount, index) => new ReceiptItem(Key(invoice, index), amount, null))
                    .Where(i => i.Amount > 0).ToList();
            var remainder = extra?.Payment.Amount ?? 0;
            return new ReceiptRow(id, p.PaidAt, g.Sum(x => x.Payment.Amount) + remainder, p.Method, receipt?.Source,
                staff.GetValueOrDefault(receipt?.CollectorId ?? Guid.Empty), p.Note, receipt?.ImageKey != null, rows,
                Version(g, extra), LockedReason(g, extra), suggested, remainder);
        }).OrderByDescending(r => r.PaidAt).ToList();
        return new(ledger.Groups, receipts, transfers.ForClinic(clinic) != null);
    }

    private static string Version(IEnumerable<(Invoice Invoice, Payment Payment)> entries, UnallocatedReceipt? extra)
    {
        var snapshot = entries.OrderBy(x => x.Invoice.Id).Select(x => new { x.Invoice.Id, x.Invoice.UpdatedAt, x.Payment });
        var bytes = System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(snapshot);
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes)) + extra?.Revision.ToString("N");
    }

    private string? LockedReason(IEnumerable<(Invoice Invoice, Payment Payment)> entries, UnallocatedReceipt? extra)
    {
        if (extra?.Payment.Method == "Transfer" && transfers.ForClinic(extra.ClinicId) != null)
            return "Giao dịch thuộc kênh đối soát ngân hàng.";
        foreach (var (invoice, payment) in entries)
        {
            if ((payment.Amount <= 0 && !Invoice.IsDebtReceipt(payment)) || payment.RefundedPaymentId.HasValue ||
                invoice.Payments.Any(p => p.RefundedPaymentId == payment.Id))
                return "Giao dịch liên quan đến hoàn tiền.";
            if (payment.Method.Equals("Transfer", StringComparison.OrdinalIgnoreCase) &&
                transfers.ForClinic(invoice.ClinicId) != null)
                return "Giao dịch thuộc kênh đối soát ngân hàng.";
        }
        return null;
    }

    public async Task<Result> ApplyPayments(Guid clinic, Guid patient, Guid actor, bool canIssue,
        ApplyPatientPayments request, CancellationToken ct)
    {
        if (request.Keys is not { Count: > 0 and <= 200 } || request.Keys.Any(string.IsNullOrWhiteSpace) ||
            request.Keys.Distinct(StringComparer.Ordinal).Count() != request.Keys.Count)
            return Result.Failure("invoice.invalid_receipt", "Hãy chọn ít nhất một thủ thuật cần thanh toán.");

        return await tx.ExecuteAsync(async token =>
        {
            if (await patients.GetByIdAsync(clinic, patient, token) == null)
                return Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân tại chi nhánh.");
            var all = await invoices.GetByClinicAsync(clinic, null, null, patient, token);
            var ledger = await Load(clinic, patient, token, all);
            var charges = new List<Charge>();
            foreach (var key in request.Keys)
            {
                if (!ledger.Charges.TryGetValue(key, out var charge) ||
                    (charge.Balance <= 0 && charge.PaidConfirmed))
                    return Result.Failure("invoice.stale", "Một thủ thuật đã được thanh toán hoặc thay đổi. Hãy làm mới công nợ.");
                if (charge.New && !canIssue)
                    return Result.Failure("invoice.permission", "Bạn không có quyền tạo hóa đơn cho thủ thuật mới.");
                charges.Add(charge);
            }

            var credits = (await invoices.GetUnallocatedAsync(clinic, patient, null, token))
                .Where(r => r.Payment.Amount > 0 && LockedReason([], r) == null)
                .OrderBy(r => r.Payment.PaidAt).ThenBy(r => r.Id).ToList();
            var dueCharges = charges.Where(c => c.Balance > 0).ToList();
            var required = dueCharges.Sum(c => c.Balance);
            if (credits.Sum(r => r.Payment.Amount) < required)
                return Result.Failure("invoice.insufficient_credit", "Số tiền phiếu thu chưa phân bổ chưa đủ thanh toán các thủ thuật đã chọn.");
            if (required == 0 && charges.All(c => c.PaidConfirmed))
                return Result.Failure("invoice.stale", "Các thủ thuật đã được xác nhận thanh toán.");

            var doctorNames = await doctors.GetNamesAsync(clinic, charges.Select(c => c.DoctorId).OfType<Guid>().Distinct(), token);
            var remaining = credits.ToDictionary(r => r.Id, r => r.Payment.Amount);
            var allocations = new Dictionary<(Guid ReceiptId, Invoice Invoice), List<ReceiptAllocation>>();
            var receiptById = credits.ToDictionary(r => r.Id);
            foreach (var charge in dueCharges)
            {
                var left = charge.Balance;
                foreach (var credit in credits)
                {
                    var available = remaining[credit.Id];
                    if (available <= 0) continue;
                    var amount = Math.Min(left, available);
                    var key = (credit.Id, charge.Invoice);
                    if (!allocations.TryGetValue(key, out var lines)) allocations[key] = lines = [];
                    lines.Add(new(charge.Index, amount, null, charge.DoctorId,
                        doctorNames.GetValueOrDefault(charge.DoctorId ?? Guid.Empty), Confirmed: true));
                    remaining[credit.Id] -= amount;
                    left -= amount;
                    if (left == 0) break;
                }
                if (left > 0)
                    return Result.Failure("invoice.insufficient_credit", "Số dư phiếu thu đã thay đổi. Hãy làm mới công nợ.");
            }

            var changed = new HashSet<Invoice>();
            foreach (var ((receiptId, invoice), lines) in allocations)
            {
                var credit = receiptById[receiptId];
                var detail = credit.Payment.Receipt;
                var receipt = new ReceiptDetail(receiptId, detail?.CollectorId ?? actor, detail?.Source,
                    lines, detail?.ImageKey);
                var payment = new Payment(lines.Sum(l => l.Amount), credit.Payment.Method, credit.Payment.PaidAt,
                    Note: credit.Payment.Note, Id: Guid.NewGuid(), Receipt: receipt);
                var registered = invoice.RegisterPayment(payment);
                if (registered.IsFailure) return registered;
                changed.Add(invoice);
            }

            // Convert any old implicit allocations into explicit line allocations and persist the
            // cashier's confirmation separately, so merely selecting a fully paid line doesn't mark it paid.
            foreach (var invoiceGroup in charges.GroupBy(c => c.Invoice))
            {
                var invoice = invoiceGroup.Key;
                var targetLines = invoiceGroup.Where(c => !c.PaidConfirmed).Select(c => c.Index).ToHashSet();
                if (targetLines.Count == 0) continue;
                var history = InvoiceAllocation.PaymentAllocations(invoice);
                foreach (var payment in invoice.Payments.Where(p => p.Amount > 0).ToArray())
                {
                    var existing = payment.Receipt?.Allocations ?? [];
                    var allocationsForPayment = existing.Count > 0
                        ? existing.ToList()
                        : history.TryGetValue(payment.Id ?? Guid.Empty, out var applied)
                            ? applied.Select((amount, index) => (amount, index))
                                .Where(x => x.amount > 0)
                                .Select(x => new ReceiptAllocation(x.index, x.amount, null,
                                    invoice.Lines[x.index].DoctorId)).ToList()
                            : [];
                    var next = allocationsForPayment.Select(item =>
                        targetLines.Contains(item.LineIndex) && !item.Confirmed ? item with { Confirmed = true } : item).ToList();
                    if (!next.Where(item => targetLines.Contains(item.LineIndex)).Any(item => item.Confirmed)) continue;
                    var receiptId = payment.Receipt?.ReceiptId ?? payment.Id ?? Guid.NewGuid();
                    var detail = new ReceiptDetail(receiptId, payment.Receipt?.CollectorId ?? actor,
                        payment.Receipt?.Source, next, payment.Receipt?.ImageKey);
                    var result = invoice.CorrectPayment(payment.Id!.Value, payment with { Receipt = detail });
                    if (result.IsFailure) return result;
                    changed.Add(invoice);
                }
                var confirmedTotal = invoice.Payments.SelectMany(p => p.Receipt?.Allocations ?? [])
                    .Where(a => targetLines.Contains(a.LineIndex) && a.Confirmed).Sum(a => a.Amount);
                var net = InvoiceAllocation.Balances(invoice).Net;
                var targetTotal = targetLines.Sum(index => net[index]);
                if (confirmedTotal < targetTotal && invoiceGroup.All(c => c.Balance <= 0))
                    return Result.Failure("invoice.stale", "Không tìm thấy khoản thu khớp với thủ thuật đã chọn.");
            }
            foreach (var invoice in changed)
                if (!InvoiceAllocation.IsValid(invoice))
                    return Result.Failure("invoice.overpayment", "Số tiền đã chọn vượt số dư của thủ thuật.");

            foreach (var invoice in changed)
            {
                if (all.All(existing => existing.Id != invoice.Id)) await invoices.AddAsync(invoice, token);
                else await invoices.ReplaceAsync(invoice, token);
            }
            foreach (var credit in credits.Where(r => remaining[r.Id] != r.Payment.Amount))
            {
                var left = remaining[credit.Id];
                await invoices.SaveUnallocatedAsync(clinic, patient, credit.Id,
                    left > 0 ? credit.Payment with { Amount = left } : null, token);
            }
            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, actor, null, "receipt.allocate",
                "patient", patient, null,
                System.Text.Json.JsonSerializer.Serialize(new { Receipts = credits.Where(r => remaining[r.Id] != r.Payment.Amount).Select(r => r.Id), Keys = request.Keys }),
                System.Text.Json.JsonSerializer.Serialize(new { Amount = required, Keys = request.Keys }), clinic), token);
            return Result.Success();
        }, ct);
    }

    public async Task<Result> ChangeReceipt(Guid clinic, Guid patient, Guid actor, Guid receiptId,
        string version, EditReceipt? edit, CancellationToken ct, bool canIssue = false)
    {
        var today = DateOnly.FromDateTime(clock.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        if (edit != null && ((edit.Image != null && edit.RemoveImage) || edit.Date == default || edit.Date > today || edit.Amount < 0 ||
            edit.Amount > 200_000_000_000_000m || decimal.Round(edit.Amount, 2) != edit.Amount ||
            edit.Method is not ("Cash" or "Card" or "Transfer" or "Insurance" or "Other") ||
            edit.Source?.Length > 160 || edit.Note?.Length > 1000 || edit.Items is not { Count: <= 200 } ||
            (edit.Amount == 0 && edit.Items.Count == 0) ||
            edit.Items.Any(i => i == null || string.IsNullOrWhiteSpace(i.Key) || i.Amount < 0 || (i.Amount == 0 && edit.Amount > 0) ||
                i.Amount > 1_000_000_000_000m || decimal.Round(i.Amount, 2) != i.Amount || i.Note?.Length > 500) ||
            edit.Items.DistinctBy(i => i.Key).Count() != edit.Items.Count ||
            (edit.Unallocate && edit.Items.Count > 0) || edit.Items.Sum(i => i.Amount) > edit.Amount))
            return Result.Failure("invoice.invalid_receipt", "Kiểm tra ngày, hình thức và số tiền trên phiếu thu.");
        if (edit?.Method == "Transfer" && transfers.ForClinic(clinic) != null)
            return Result.Failure("invoice.reconcile", "Vui lòng đối soát chuyển khoản tại màn hình hóa đơn.");

        var upload = await SaveImage(edit?.Image, ct);
        if (upload.IsFailure) return upload;
        var imageKey = upload.Value;
        var outcome = await tx.ExecuteAsync(async token =>
        {
            if (await patients.GetByIdAsync(clinic, patient, token) == null)
                return Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân tại chi nhánh.");
            var all = await invoices.GetByClinicAsync(clinic, null, null, patient, token);
            var entries = all.SelectMany(inv => inv.Payments
                .Where(p => (p.Receipt?.ReceiptId ?? p.Id) == receiptId)
                .Select(p => (Invoice: inv, Payment: p))).ToList();
            var extra = (await invoices.GetUnallocatedAsync(clinic, patient, receiptId, token)).SingleOrDefault();
            if (entries.Count == 0 && extra == null)
                return Result.Failure("invoice.payment_not_found", "Không tìm thấy phiếu thu.");
            if (version != Version(entries, extra) || entries.Any(x => x.Invoice.Status == InvoiceStatus.Cancelled))
                return Result.Failure("invoice.stale", "Hóa đơn đã thay đổi. Hãy làm mới công nợ và thử lại.");
            if (LockedReason(entries, extra) is { } reason)
                return Result.Failure("invoice.locked", reason);
            var original = entries.FirstOrDefault().Payment ?? extra!.Payment;
            Payment? remainder = null;
            var collector = original.Receipt?.CollectorId ?? Guid.Empty;
            var previous = entries.ToDictionary(x => x.Invoice, x => x.Payment);
            var replacements = new Dictionary<Invoice, Payment>();
            var issued = new HashSet<Invoice>();
            if (edit != null)
            {
                var local = original.PaidAt.ToOffset(TimeSpan.FromHours(7));
                var date = local.AddDays(edit.Date.DayNumber - DateOnly.FromDateTime(local.DateTime).DayNumber).ToUniversalTime();
                var attachment = edit.RemoveImage ? null : imageKey ?? original.Receipt?.ImageKey;
                Payment Replacement(Invoice invoice, List<ReceiptAllocation> lines)
                {
                    var amount = lines.Count == 0 ? edit.Amount : lines.Sum(l => l.Amount);
                    var payment = previous.GetValueOrDefault(invoice) ?? new Payment(amount, edit.Method, date, Id: Guid.NewGuid());
                    return payment with
                    {
                        PaidAt = date, Method = edit.Method, Amount = amount, Note = edit.Note?.Trim(),
                        Receipt = new(receiptId, collector, edit.Source?.Trim(), lines, attachment)
                    };
                }

                // Preserve the original association of cashier payments unless explicitly detached.
                var legacy = edit.Items.Count == 0 && !edit.Unallocate && entries.Count == 1 &&
                    extra == null && original.Receipt?.Allocations.Count is null or 0;
                if (legacy)
                    replacements.Add(entries[0].Invoice, Replacement(entries[0].Invoice, []));
                else if (edit.Items.Count == 0 && entries.Count > 0 && !edit.Unallocate)
                    return Result.Failure("invoice.invalid_receipt", "Chọn bỏ phân bổ nếu muốn tách phiếu khỏi hóa đơn.");
                var left = edit.Amount - edit.Items.Sum(i => i.Amount);
                if (!legacy && left > 0)
                    remainder = new Payment(left, edit.Method, date, Note: edit.Note?.Trim(), Id: receiptId,
                        Receipt: new(receiptId, collector, edit.Source?.Trim(), [], attachment));

                if (edit.Items.Count > 0)
                {
                    var ledger = await Load(clinic, patient, token, all);
                    var catalogResult = await AddCatalogCharges(ledger, clinic, patient, Guid.NewGuid(), canIssue, edit.Items, token);
                    if (catalogResult.IsFailure) return catalogResult;
                    var assigned = await doctors.GetNamesAsync(clinic, edit.Items.Select(i => i.DoctorId).OfType<Guid>(), token);
                    var allocations = new Dictionary<Invoice, List<ReceiptAllocation>>();
                    foreach (var item in edit.Items)
                    {
                        if (!ledger.Charges.TryGetValue(item.Key, out var charge))
                            return Result.Failure("invoice.invalid_receipt", "Thủ thuật không thuộc hồ sơ này hoặc đã thay đổi.");
                        if (charge.New && !canIssue)
                            return Result.Failure("invoice.permission", "Bạn không có quyền tạo hóa đơn cho thủ thuật mới.");
                        var prior = previous.GetValueOrDefault(charge.Invoice);
                        var old = prior?.Receipt?.Allocations.FirstOrDefault(a => a.LineIndex == charge.Index);
                        var doctorId = item.DoctorId ?? old?.DoctorId;
                        var doctorName = old?.DoctorName;
                        if (doctorId != old?.DoctorId || (old == null && (prior == null || prior.Receipt?.Allocations.Count > 0)))
                        {
                            if (doctorId is not Guid id || !assigned.TryGetValue(id, out doctorName))
                                return Result.Failure("invoice.doctor", "Hãy chọn bác sĩ đang làm việc tại chi nhánh.");
                        }
                        if (!allocations.TryGetValue(charge.Invoice, out var lines))
                            allocations[charge.Invoice] = lines = [];
                        lines.Add(new(charge.Index, item.Amount, item.Note?.Trim(), doctorId, doctorName,
                            old?.CatalogSale == true || item.Key.StartsWith("service:", StringComparison.Ordinal),
                            old?.Confirmed == true));
                        if (charge.New) issued.Add(charge.Invoice);
                    }
                    foreach (var (invoice, lines) in allocations)
                        replacements.Add(invoice, Replacement(invoice, lines));
                }
            }

            // Replace in place to preserve payment IDs and the replay order of historical payments.
            var changes = previous.Keys.Union(replacements.Keys).Select(invoice =>
                (Invoice: invoice, Before: previous.GetValueOrDefault(invoice), After: replacements.GetValueOrDefault(invoice))).ToList();
            foreach (var change in changes)
            {
                var result = change.Before != null
                    ? change.Invoice.CorrectPayment(change.Before.Id!.Value, change.After)
                    : change.Invoice.RegisterPayment(change.After!);
                if (result.IsFailure) return result;
                if (!InvoiceAllocation.IsValid(change.Invoice))
                    return Result.Failure("invoice.overpayment", "Số tiền vượt số dư của một thủ thuật trên hóa đơn.");
            }

            // Validate every part of a multi-invoice receipt before the first database write.
            foreach (var change in changes)
            {
                if (issued.Contains(change.Invoice)) await invoices.AddAsync(change.Invoice, token);
                else await invoices.ReplaceAsync(change.Invoice, token);
            }
            if (extra != null || remainder != null)
                await invoices.SaveUnallocatedAsync(clinic, patient, receiptId, remainder, token);
            await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, actor, null,
                edit == null ? "receipt.delete" : "receipt.update", "receipt", receiptId, null,
                System.Text.Json.JsonSerializer.Serialize(new { Invoices = changes.Select(c => new { c.Invoice.Id, Payment = c.Before }), Unallocated = extra?.Payment }),
                edit == null ? null : System.Text.Json.JsonSerializer.Serialize(new { Invoices = changes.Select(c => new { c.Invoice.Id, Payment = c.After }), Unallocated = remainder }),
                clinic), token);
            return Result.Success();
        }, ct);
        if (outcome.IsFailure && imageKey != null) await files.DeleteAsync(imageKey, CancellationToken.None);
        return outcome;
    }

    public async Task<Stream?> Image(Guid clinic, Guid patient, Guid receiptId, CancellationToken ct)
    {
        var rows = await invoices.GetByClinicAsync(clinic, null, null, patient, ct);
        var key = rows.SelectMany(i => i.Payments).FirstOrDefault(p => p.Receipt?.ReceiptId == receiptId)?.Receipt?.ImageKey;
        key ??= (await invoices.GetUnallocatedAsync(clinic, patient, receiptId, ct)).SingleOrDefault()?.Payment.Receipt?.ImageKey;
        return key == null ? null : await files.OpenReadAsync(key, ct);
    }

    private async Task<Result<string?>> SaveImage(string? image, CancellationToken ct)
    {
        if (image == null) return Result<string?>.Success(null);
        if (image.Length > 2_800_000)
            return Result<string?>.Failure("invoice.image", "Ảnh chứng từ quá lớn.");
        var data = new byte[image.Length];
        if (!Convert.TryFromBase64String(image, data, out var size) || size < 4 ||
            data[0] != 255 || data[1] != 216 || data[2] != 255 || data[size-2] != 255 || data[size-1] != 217)
            return Result<string?>.Failure("invoice.image", "Ảnh chứng từ không hợp lệ.");
        using var stream = new MemoryStream(data, 0, size);
        return Result<string?>.Success(await files.SaveAsync(stream, "receipt.jpg", "image/jpeg", ct));
    }

    private async Task<Result> AddCatalogCharges(Ledger ledger, Guid clinic, Guid patient, Guid invoiceId,
        bool canIssue, List<ReceiptItem> items, CancellationToken token)
    {
        var additions = items.Where(i => i.Key.StartsWith("service:", StringComparison.Ordinal)).ToList();
        if (additions.Count > 0)
        {
            if (!canIssue)
                return Result.Failure("invoice.permission", "Bạn không có quyền tạo hóa đơn cho thủ thuật mới.");
            var catalog = (await services.GetAllActiveAsync(token)).ToDictionary(s => $"service:{s.Id}");
            // One catalog invoice per receipt, even if it includes several new services.
            var sale = new Invoice(invoiceId, patient, clinic, $"DV-{invoiceId:N}"[..15]);
            foreach (var item in additions)
            {
                if (!catalog.TryGetValue(item.Key, out var service) || service.UnitPrice != item.CatalogPrice)
                    return Result.Failure("invoice.catalog", "Dịch vụ hoặc đơn giá đã thay đổi. Vui lòng mở lại phiếu thu.");
                var added = sale.AddLine(new(service.Name, 1, service.UnitPrice, service.Id));
                if (added.IsFailure) return added;
                ledger.Charges.Add(item.Key, new(sale, sale.Lines.Count - 1, service.UnitPrice, true, null, false));
            }
        }
        return Result.Success();
    }

    public async Task<Result> Collect(Guid clinic, Guid patient, Guid actor, bool canIssue, CollectReceipt request, CancellationToken ct)
    {
        var now = clock.UtcNow.ToOffset(TimeSpan.FromHours(7));
        if (request.RequestId == Guid.Empty || request.Date == default || request.Date > DateOnly.FromDateTime(now.DateTime)
            || request.Method is not ("Cash" or "Card" or "Transfer" or "Insurance" or "Other")
            || request.Source?.Length > 160 || request.Note?.Length > 1000
            || request.Amount < 0 || request.Amount > 200_000_000_000_000m || decimal.Round(request.Amount, 2) != request.Amount
            || request.Items is not { Count: <= 200 }
            || (request.Amount == 0 && request.Items.Count == 0)
            || request.Items.Any(i => i == null || string.IsNullOrWhiteSpace(i.Key) || i.Note?.Length > 500 ||
                i.Amount < 0 || (i.Amount == 0 && request.Amount > 0) || i.Amount > 1_000_000_000_000m || decimal.Round(i.Amount, 2) != i.Amount)
            || request.Items.DistinctBy(i => i.Key).Count() != request.Items.Count
            || request.Items.Sum(i => i.Amount) > request.Amount)
            return Result.Failure("invoice.invalid_receipt", "Kiểm tra ngày thu, hình thức và số tiền phân bổ cho từng thủ thuật.");
        if (request.Method == "Transfer" && transfers.ForClinic(clinic) != null)
            return Result.Failure("invoice.reconcile", "Vui lòng đối soát chuyển khoản tại màn hình hóa đơn.");
        if (await patients.GetByIdAsync(clinic, patient, ct) == null)
            return Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân tại chi nhánh.");

        var assigned = await doctors.GetNamesAsync(clinic, request.Items.Select(i => i.DoctorId).OfType<Guid>(), ct);
        if (request.Items.Any(i => i.DoctorId is not Guid id || !assigned.ContainsKey(id)))
            return Result.Failure("invoice.doctor", "Hãy chọn bác sĩ đang làm việc tại chi nhánh cho từng thủ thuật.");

        var upload = await SaveImage(request.Image, ct);
        if (upload.IsFailure) return upload;
        var imageKey = upload.Value;
        var paidAt = new DateTimeOffset(request.Date.ToDateTime(TimeOnly.FromDateTime(now.DateTime)), now.Offset).ToUniversalTime();
        var result = await tx.ExecuteAsync(async token =>
        {
            var all = await invoices.GetByClinicAsync(clinic, null, null, patient, token);
            if (all.Any(i => i.Payments.Any(p => (p.Receipt?.ReceiptId ?? p.Id) == request.RequestId)) ||
                (await invoices.GetUnallocatedAsync(clinic, patient, request.RequestId, token)).Count > 0)
                return Result.Failure("invoice.duplicate", "Phiếu này đã được ghi nhận. Vui lòng làm mới danh sách.");
            var left = request.Amount - request.Items.Sum(i => i.Amount);
            async Task SaveRemainder()
            {
                var detail = new ReceiptDetail(request.RequestId, actor, request.Source?.Trim(), [], imageKey);
                var payment = new Payment(left, request.Method, paidAt, Note: request.Note?.Trim(), Id: request.RequestId, Receipt: detail);
                await invoices.SaveUnallocatedAsync(clinic, patient, request.RequestId, payment, token);
            }
            if (request.Items.Count == 0)
            {
                await SaveRemainder();
                return Result.Success();
            }
            var ledger = await Load(clinic, patient, token, all);
            var catalogResult = await AddCatalogCharges(ledger, clinic, patient, request.RequestId, canIssue, request.Items, token);
            if (catalogResult.IsFailure) return catalogResult;
            foreach (var item in request.Items)
            {
                if (!ledger.Charges.TryGetValue(item.Key, out var charge) || item.Amount > charge.Balance)
                    return Result.Failure("invoice.overpayment", "Số dư thủ thuật đã thay đổi. Hãy làm mới và kiểm tra lại.");
                if (charge.New && !canIssue)
                    return Result.Failure("invoice.permission", "Bạn không có quyền tạo hóa đơn cho thủ thuật mới.");
            }

            var pending = new List<Charge>();
            foreach (var group in request.Items.GroupBy(item => ledger.Charges[item.Key].Invoice))
            {
                var lines = group.Select(i => new ReceiptAllocation(ledger.Charges[i.Key].Index, i.Amount,
                    i.Note?.Trim(), i.DoctorId, assigned[i.DoctorId!.Value],
                    i.Key.StartsWith("service:", StringComparison.Ordinal))).ToList();
                var detail = new ReceiptDetail(request.RequestId, actor, request.Source?.Trim(), lines, imageKey);
                var registered = group.Key.RegisterPayment(new(group.Sum(i => i.Amount), request.Method,
                    paidAt, Note: request.Note?.Trim(), Receipt: detail));
                if (registered.IsFailure) return registered;
                pending.Add(ledger.Charges[group.First().Key]);
            }
            // A failed result does not roll back WithTransactionAsync, so validate every invoice before writing.
            foreach (var charge in pending)
            {
                if (charge.New) await invoices.AddAsync(charge.Invoice, token);
                else await invoices.ReplaceAsync(charge.Invoice, token);
            }
            if (left > 0) await SaveRemainder();
            return Result.Success();
        }, ct);
        if (result.IsFailure && imageKey != null) await files.DeleteAsync(imageKey, CancellationToken.None);
        return result;
    }
}
