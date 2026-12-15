using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Appointments;
using DentalManagement.Application.Common;
using DentalManagement.Application.Invoices;
using DentalManagement.Application.Patients;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Treatments;
using FluentValidation;

namespace DentalManagement.Application.Reports.DoctorRevenue;

public sealed class GetDoctorRevenueHandler
    : IQueryHandler<GetDoctorRevenueQuery, Result<DoctorRevenueReportDto>>
{
    private readonly IInvoiceRepository _invoices;
    private readonly ITreatmentStepRepository _steps;
    private readonly ITreatmentPlanRepository _plans;
    private readonly IDoctorRepository _doctors;
    private readonly IPatientDoctorDirectory _doctorDirectory;
    private readonly IClock _clock;
    private readonly IValidator<GetDoctorRevenueQuery> _validator;

    private sealed class DoctorAccumulator
    {
        public int TreatmentCount { get; set; }
        public decimal CompletedTreatmentValue { get; set; }
        public decimal InvoicedAmount { get; set; }
        public decimal CollectedAmount { get; set; }
        public decimal RefundAmount { get; set; }
    }

    public GetDoctorRevenueHandler(
        IInvoiceRepository invoices,
        ITreatmentStepRepository steps,
        ITreatmentPlanRepository plans,
        IDoctorRepository doctors,
        IPatientDoctorDirectory doctorDirectory,
        IClock clock,
        IValidator<GetDoctorRevenueQuery> validator)
    {
        _invoices = invoices;
        _steps = steps;
        _plans = plans;
        _doctors = doctors;
        _doctorDirectory = doctorDirectory;
        _clock = clock;
        _validator = validator;
    }

    public async Task<Result<DoctorRevenueReportDto>> Handle(
        GetDoctorRevenueQuery query,
        CancellationToken cancellationToken)
    {
        var validation = await _validator.ValidateAsync(query, cancellationToken);
        if (!validation.IsValid)
        {
            return Result<DoctorRevenueReportDto>.Failure(
                "doctor_revenue.invalid_query",
                string.Join(" ", validation.Errors.Select(e => e.ErrorMessage)));
        }

        var (from, to) = ResolveDateRange(query, _clock.UtcNow);

        var completedStepsTask = _steps.GetCompletedByClinicAsync(query.ClinicId, from, to, cancellationToken);
        var invoicesTask = _invoices.GetForFinancialReportAsync(query.ClinicId, from, to, cancellationToken);
        var doctorsTask = _doctors.GetByClinicAsync(query.ClinicId, cancellationToken);
        await Task.WhenAll(completedStepsTask, invoicesTask, doctorsTask);

        var completedSteps = await completedStepsTask;
        var allInvoices = await invoicesTask;
        var clinicDoctors = await doctorsTask;
        var clinicDoctorMap = clinicDoctors.ToDictionary(d => d.Id);
        var clinicDoctorIds = clinicDoctorMap.Keys.ToHashSet();

        var doctorNames = clinicDoctorIds.Count > 0
            ? await _doctorDirectory.GetNamesAsync(query.ClinicId, clinicDoctorIds, cancellationToken)
            : new Dictionary<Guid, string>();

        // Batch-load TreatmentSteps referenced by invoice lines (no N+1)
        var stepMap = completedSteps.ToDictionary(s => s.Id);
        var missingStepIds = allInvoices
            .SelectMany(i => i.Lines)
            .Select(l => l.TreatmentStepId)
            .OfType<Guid>()
            .Where(id => !stepMap.ContainsKey(id))
            .Distinct()
            .ToArray();

        if (missingStepIds.Length > 0)
        {
            var extraSteps = await _steps.GetByIdsAsync(query.ClinicId, missingStepIds, cancellationToken);
            foreach (var s in extraSteps)
                stepMap[s.Id] = s;
        }

        // Batch-load TreatmentPlans for TreatmentStep.DoctorId ?? TreatmentPlan.DoctorId fallback
        var planIds = stepMap.Values.Select(s => s.TreatmentPlanId).Distinct().ToArray();
        var planMap = planIds.Length > 0
            ? (await _plans.GetByIdsAsync(query.ClinicId, planIds, cancellationToken)).ToDictionary(p => p.Id)
            : new Dictionary<Guid, TreatmentPlan>();

        var accumulators = clinicDoctorIds.ToDictionary(id => id, _ => new DoctorAccumulator());
        int unattributedTreatmentCount = 0;
        decimal unattributedCompletedValue = 0m;
        decimal unattributedInvoiced = 0m;
        decimal unattributedCollected = 0m;
        decimal unattributedRefunded = 0m;
        int warningsCount = 0;

        var invoicedChartEvents = new List<(DateTimeOffset At, decimal Amount)>();
        var collectedChartEvents = new List<(DateTimeOffset At, decimal Amount)>();

        Guid? ResolveValidDoctor(Guid? candidateId)
        {
            if (!candidateId.HasValue) return null;
            if (clinicDoctorIds.Contains(candidateId.Value)) return candidateId.Value;

            warningsCount++;
            return null;
        }

        // 1. Completed Treatment Value (independent of Invoice status)
        foreach (var step in completedSteps)
        {
            planMap.TryGetValue(step.TreatmentPlanId, out var plan);
            var docId = ResolveValidDoctor(step.DoctorId ?? plan?.DoctorId);

            if (docId is { } validDocId)
            {
                accumulators[validDocId].TreatmentCount++;
                accumulators[validDocId].CompletedTreatmentValue += step.Cost;
            }
            else
            {
                unattributedTreatmentCount++;
                unattributedCompletedValue += step.Cost;
            }
        }

        // 2. Invoiced Amount (non-cancelled invoices issued in period)
        foreach (var inv in allInvoices)
        {
            if (inv.Status == InvoiceStatus.Cancelled || inv.IssuedAt < from || inv.IssuedAt > to)
                continue;

            var netLines = InvoiceAllocation.NetAmounts(inv.Lines.Select(l => l.Amount).ToArray(), inv.DiscountValue);
            for (int i = 0; i < inv.Lines.Count; i++)
            {
                var line = inv.Lines[i];
                var step = line.TreatmentStepId is { } sid ? stepMap.GetValueOrDefault(sid) : null;
                var plan = step is not null ? planMap.GetValueOrDefault(step.TreatmentPlanId) : null;
                var docId = ResolveValidDoctor(line.DoctorId ?? step?.DoctorId ?? plan?.DoctorId);

                if (docId is { } validDocId)
                    accumulators[validDocId].InvoicedAmount += netLines[i];
                else
                    unattributedInvoiced += netLines[i];

                if (!query.DoctorId.HasValue || docId == query.DoctorId)
                    invoicedChartEvents.Add((inv.IssuedAt, netLines[i]));
            }
        }

        // 3. Collected & Refund Amount (cash-flow based; includes Cancelled invoices; replays Payments for Refunds)
        foreach (var inv in allInvoices)
        {
            var lineDoctors = new Guid?[inv.Lines.Count];
            for (int i = 0; i < inv.Lines.Count; i++)
            {
                var line = inv.Lines[i];
                var step = line.TreatmentStepId is { } sid ? stepMap.GetValueOrDefault(sid) : null;
                var plan = step is not null ? planMap.GetValueOrDefault(step.TreatmentPlanId) : null;
                lineDoctors[i] = ResolveValidDoctor(line.DoctorId ?? step?.DoctorId ?? plan?.DoctorId);
            }

            var netLines = InvoiceAllocation.NetAmounts(inv.Lines.Select(l => l.Amount).ToArray(), inv.DiscountValue);
            var cumulativeLinePaid = new decimal[netLines.Length];
            var paymentLineRemaining = new Dictionary<Guid, decimal[]>();
            var paymentLineDoctors = new Dictionary<Guid, Guid?[]>();
            var paymentUnattributedRemaining = new Dictionary<Guid, decimal>();

            foreach (var p in inv.Payments)
            {
                var inPeriod = p.PaidAt >= from && p.PaidAt <= to;

                if (p.Amount < 0)
                {
                    // Refund: reverse-order deduction across InvoiceLines 0..N-1 (matching InvoiceAllocation.Replay),
                    // then Unattributed remainder if any.
                    var refundLeft = -p.Amount;
                    if (p.RefundedPaymentId is { } origId &&
                        paymentLineRemaining.TryGetValue(origId, out var rem) &&
                        paymentLineDoctors.TryGetValue(origId, out var origDocs))
                    {
                        for (int i = rem.Length - 1; i >= 0 && refundLeft > 0; i--)
                        {
                            var take = Math.Min(refundLeft, rem[i]);
                            if (take <= 0) continue;
                            rem[i] -= take;
                            cumulativeLinePaid[i] = Math.Max(0m, cumulativeLinePaid[i] - take);
                            refundLeft -= take;

                            if (inPeriod)
                            {
                                var docId = origDocs[i];
                                if (docId is { } validDocId)
                                {
                                    accumulators[validDocId].CollectedAmount -= take;
                                    accumulators[validDocId].RefundAmount += take;
                                }
                                else
                                {
                                    unattributedCollected -= take;
                                    unattributedRefunded += take;
                                }

                                if (!query.DoctorId.HasValue || docId == query.DoctorId)
                                    collectedChartEvents.Add((p.PaidAt, -take));
                            }
                        }

                        if (refundLeft > 0 &&
                            paymentUnattributedRemaining.TryGetValue(origId, out var unattrRem) &&
                            unattrRem > 0)
                        {
                            var take = Math.Min(refundLeft, unattrRem);
                            paymentUnattributedRemaining[origId] = unattrRem - take;
                            refundLeft -= take;

                            if (inPeriod)
                            {
                                unattributedCollected -= take;
                                unattributedRefunded += take;
                                if (!query.DoctorId.HasValue)
                                    collectedChartEvents.Add((p.PaidAt, -take));
                            }
                        }

                        if (refundLeft > 0)
                        {
                            warningsCount++;
                        }
                    }
                    else if (p.RefundedPaymentId.HasValue)
                    {
                        warningsCount++;
                    }

                    if (refundLeft > 0 && inPeriod)
                    {
                        unattributedCollected -= refundLeft;
                        unattributedRefunded += refundLeft;
                        if (!query.DoctorId.HasValue)
                            collectedChartEvents.Add((p.PaidAt, -refundLeft));
                    }
                    continue;
                }

                // Positive Payment
                var allocatedAmounts = new decimal[inv.Lines.Count];
                var allocatedDocs = new Guid?[inv.Lines.Count];
                decimal unattributedPart = 0m;

                if (p.Receipt is { Allocations.Count: > 0 } receipt)
                {
                    bool validReceipt = receipt.Allocations.All(a =>
                        a.LineIndex >= 0 &&
                        a.LineIndex < inv.Lines.Count &&
                        a.Amount > 0) &&
                        receipt.Allocations.GroupBy(a => a.LineIndex).All(g => g.Count() == 1);

                    decimal allocatedSum = validReceipt ? receipt.Allocations.Sum(a => a.Amount) : 0m;

                    if (validReceipt && allocatedSum <= p.Amount)
                    {
                        foreach (var alloc in receipt.Allocations)
                        {
                            var docId = ResolveValidDoctor(alloc.DoctorId ?? lineDoctors[alloc.LineIndex]);
                            allocatedAmounts[alloc.LineIndex] = alloc.Amount;
                            allocatedDocs[alloc.LineIndex] = docId;
                            cumulativeLinePaid[alloc.LineIndex] += alloc.Amount;
                        }
                        unattributedPart = p.Amount - allocatedSum;
                    }
                    else
                    {
                        // Over-allocation or invalid Receipt.Allocations: discard invalid allocations, fallback to sequential InvoiceAllocation
                        warningsCount++;

                        unattributedPart = ApplySequentialFallback(
                            p.Amount, netLines, cumulativeLinePaid, lineDoctors, allocatedAmounts, allocatedDocs);
                    }
                }
                else
                {
                    // Direct payment (Receipt == null): sequential line allocation matching InvoiceAllocation
                    unattributedPart = ApplySequentialFallback(
                        p.Amount, netLines, cumulativeLinePaid, lineDoctors, allocatedAmounts, allocatedDocs);
                }

                // Store line-level allocations (0..N-1) and unattributed remainder separately to match cumulativeLinePaid indices 1-to-1
                if (p.Id is { } pid)
                {
                    paymentLineRemaining[pid] = allocatedAmounts;
                    paymentLineDoctors[pid] = allocatedDocs;
                    paymentUnattributedRemaining[pid] = unattributedPart;
                }

                if (inPeriod)
                {
                    for (int i = 0; i < inv.Lines.Count; i++)
                    {
                        if (allocatedAmounts[i] == 0m) continue;
                        var docId = allocatedDocs[i];
                        if (docId is { } validDocId)
                            accumulators[validDocId].CollectedAmount += allocatedAmounts[i];
                        else
                            unattributedCollected += allocatedAmounts[i];

                        if (!query.DoctorId.HasValue || docId == query.DoctorId)
                            collectedChartEvents.Add((p.PaidAt, allocatedAmounts[i]));
                    }

                    if (unattributedPart > 0m)
                    {
                        unattributedCollected += unattributedPart;
                        if (!query.DoctorId.HasValue)
                            collectedChartEvents.Add((p.PaidAt, unattributedPart));
                    }
                }
            }
        }

        var doctorItems = accumulators
            .Where(kv => !query.DoctorId.HasValue || kv.Key == query.DoctorId.Value)
            .Select(kv =>
            {
                var doc = clinicDoctorMap[kv.Key];
                var acc = kv.Value;
                var name = doctorNames.GetValueOrDefault(kv.Key) ?? doc.MedicalLicenseNumber;
                return new DoctorRevenueItemDto(
                    kv.Key,
                    name,
                    doc.Specialty,
                    acc.TreatmentCount,
                    acc.CompletedTreatmentValue,
                    acc.InvoicedAmount,
                    acc.CollectedAmount,
                    acc.RefundAmount);
            })
            .OrderByDescending(d => d.CollectedAmount)
            .ThenByDescending(d => d.InvoicedAmount)
            .ThenBy(d => d.DoctorName)
            .ToList();

        var summary = new DoctorRevenueSummaryDto(
            doctorItems.Sum(d => d.TreatmentCount) + (query.DoctorId.HasValue ? 0 : unattributedTreatmentCount),
            doctorItems.Sum(d => d.CompletedTreatmentValue) + (query.DoctorId.HasValue ? 0m : unattributedCompletedValue),
            doctorItems.Sum(d => d.InvoicedAmount) + (query.DoctorId.HasValue ? 0m : unattributedInvoiced),
            doctorItems.Sum(d => d.CollectedAmount) + (query.DoctorId.HasValue ? 0m : unattributedCollected),
            doctorItems.Sum(d => d.RefundAmount) + (query.DoctorId.HasValue ? 0m : unattributedRefunded),
            query.DoctorId.HasValue ? 0 : unattributedTreatmentCount,
            query.DoctorId.HasValue ? 0m : unattributedCompletedValue,
            query.DoctorId.HasValue ? 0m : unattributedInvoiced,
            query.DoctorId.HasValue ? 0m : unattributedCollected,
            query.DoctorId.HasValue ? 0m : unattributedRefunded,
            warningsCount);

        var chartData = BuildChartData(from, to, invoicedChartEvents, collectedChartEvents);

        return Result<DoctorRevenueReportDto>.Success(new DoctorRevenueReportDto(
            query.ClinicId,
            from,
            to,
            query.Preset,
            query.DoctorId,
            summary,
            doctorItems,
            chartData));
    }

    private static decimal ApplySequentialFallback(
        decimal paymentAmount,
        decimal[] netLines,
        decimal[] cumulativeLinePaid,
        Guid?[] lineDoctors,
        decimal[] allocatedAmounts,
        Guid?[] allocatedDocs)
    {
        var left = paymentAmount;
        for (int i = 0; i < netLines.Length && left > 0m; i++)
        {
            var balance = Math.Max(0m, netLines[i] - cumulativeLinePaid[i]);
            if (balance <= 0m) continue;
            var take = Math.Min(left, balance);
            allocatedAmounts[i] = take;
            allocatedDocs[i] = lineDoctors[i];
            cumulativeLinePaid[i] += take;
            left -= take;
        }
        return left;
    }

    private static (DateTimeOffset From, DateTimeOffset To) ResolveDateRange(
        GetDoctorRevenueQuery query,
        DateTimeOffset utcNow)
    {
        if (query.Preset == "custom")
        {
            if (query.FromDate.HasValue && query.ToDate.HasValue)
            {
                var customFromUtc = new DateTimeOffset(query.FromDate.Value.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime();
                var customToUtc = new DateTimeOffset(query.ToDate.Value.AddDays(1).ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime().AddTicks(-1);
                return (customFromUtc, customToUtc);
            }
            return (query.From!.Value.ToUniversalTime(), query.To!.Value.ToUniversalTime());
        }

        var localNow = utcNow.ToOffset(AppointmentSchedule.ClinicOffset);
        var localToday = DateOnly.FromDateTime(localNow.DateTime);

        var (fromLocal, toLocal) = query.Preset switch
        {
            "today" => (localToday, localToday),
            "last7days" => (localToday.AddDays(-6), localToday),
            "thisMonth" => (new DateOnly(localToday.Year, localToday.Month, 1), localToday),
            "lastMonth" => GetLastMonthRange(localToday),
            "thisYear" => (new DateOnly(localToday.Year, 1, 1), localToday),
            _ => (new DateOnly(localToday.Year, localToday.Month, 1), localToday)
        };

        var fromUtc = new DateTimeOffset(fromLocal.ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime();
        var toUtc = new DateTimeOffset(toLocal.AddDays(1).ToDateTime(TimeOnly.MinValue), AppointmentSchedule.ClinicOffset).ToUniversalTime().AddTicks(-1);
        return (fromUtc, toUtc);
    }

    private static (DateOnly From, DateOnly To) GetLastMonthRange(DateOnly localToday)
    {
        var firstOfThisMonth = new DateOnly(localToday.Year, localToday.Month, 1);
        var firstOfLastMonth = firstOfThisMonth.AddMonths(-1);
        return (firstOfLastMonth, firstOfThisMonth.AddDays(-1));
    }

    private static IReadOnlyList<DoctorRevenueChartPointDto> BuildChartData(
        DateTimeOffset fromUtc,
        DateTimeOffset toUtc,
        IReadOnlyList<(DateTimeOffset At, decimal Amount)> invoicedEvents,
        IReadOnlyList<(DateTimeOffset At, decimal Amount)> collectedEvents)
    {
        var fromLocalDate = DateOnly.FromDateTime(fromUtc.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        var toLocalDate = DateOnly.FromDateTime(toUtc.ToOffset(AppointmentSchedule.ClinicOffset).DateTime);
        var totalDays = toLocalDate.DayNumber - fromLocalDate.DayNumber + 1;
        var byMonth = totalDays > 62;

        static string ToKey(DateTimeOffset timestamp, bool monthly)
        {
            var local = timestamp.ToOffset(AppointmentSchedule.ClinicOffset);
            return monthly ? local.ToString("yyyy-MM") : local.ToString("yyyy-MM-dd");
        }

        var invoicedByKey = invoicedEvents
            .GroupBy(e => ToKey(e.At, byMonth))
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

        var collectedByKey = collectedEvents
            .GroupBy(e => ToKey(e.At, byMonth))
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

        var keys = new List<string>();
        if (byMonth)
        {
            var cursor = new DateOnly(fromLocalDate.Year, fromLocalDate.Month, 1);
            var endMonth = new DateOnly(toLocalDate.Year, toLocalDate.Month, 1);
            while (cursor <= endMonth)
            {
                keys.Add(cursor.ToString("yyyy-MM"));
                cursor = cursor.AddMonths(1);
            }
        }
        else
        {
            var cursor = fromLocalDate;
            while (cursor <= toLocalDate)
            {
                keys.Add(cursor.ToString("yyyy-MM-dd"));
                cursor = cursor.AddDays(1);
            }
        }

        return keys.Select(key => new DoctorRevenueChartPointDto(
            key,
            invoicedByKey.GetValueOrDefault(key, 0m),
            collectedByKey.GetValueOrDefault(key, 0m))).ToList();
    }
}
