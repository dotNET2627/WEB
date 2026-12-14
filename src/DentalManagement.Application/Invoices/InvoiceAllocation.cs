using DentalManagement.Domain.Billing;

namespace DentalManagement.Application.Invoices;

public static class InvoiceAllocation
{
    // Round cumulative totals so a discount split across lines always adds up exactly.
    public static decimal[] NetAmounts(decimal[] amounts, decimal discount)
    {
        var gross = amounts.Sum();
        if (gross == 0 || discount <= 0) return amounts;
        var net = Math.Max(0, gross - discount);
        var precision = net == decimal.Truncate(net) && amounts.All(x => x == decimal.Truncate(x)) ? 0 : 2;
        decimal cumulative = 0, previous = 0;
        return amounts.Select(amount =>
        {
            cumulative += amount;
            var next = cumulative == gross ? net : Math.Round(cumulative * net / gross, precision);
            var result = next - previous;
            previous = next;
            return result;
        }).ToArray();
    }

    public static (decimal[] Net, decimal[] Paid, bool Estimated) Balances(Invoice invoice) =>
        Replay(invoice, out _);

    public static IReadOnlyDictionary<Guid, decimal[]> PaymentAllocations(Invoice invoice)
    {
        var history = new Dictionary<Guid, decimal[]>();
        Replay(invoice, out _, history);
        return history;
    }

    public static bool IsValid(Invoice invoice)
    {
        Replay(invoice, out var valid);
        return valid;
    }

    private static (decimal[] Net, decimal[] Paid, bool Estimated) Replay(Invoice invoice, out bool valid,
        Dictionary<Guid, decimal[]>? history = null)
    {
        valid = true;
        var net = NetAmounts(invoice.Lines.Select(l => l.Amount).ToArray(), invoice.DiscountValue);
        var paid = new decimal[net.Length];
        history ??= new Dictionary<Guid, decimal[]>();
        var estimated = false;
        // Replay the append order, not the user-entered collection date.
        foreach (var payment in invoice.Payments)
        {
            if (payment.RefundedPaymentId is Guid original && history.TryGetValue(original, out var remaining))
            {
                var refund = -payment.Amount;
                for (int i = remaining.Length - 1; i >= 0 && refund > 0; i--)
                {
                    var amount = Math.Min(refund, remaining[i]);
                    paid[i] -= amount;
                    remaining[i] -= amount;
                    refund -= amount;
                }
                continue;
            }

            var applied = new decimal[net.Length];
            if (payment.Receipt is { Allocations.Count: > 0 } receipt)
            {
                foreach (var line in receipt.Allocations)
                    applied[line.LineIndex] += line.Amount;
            }
            else
            {
                // Older cashier payments only identify the invoice.
                var left = payment.Amount;
                for (int i = 0; i < net.Length && left > 0; i++)
                {
                    applied[i] = Math.Min(left, net[i] - paid[i]);
                    left -= applied[i];
                }
                estimated |= net.Length > 1;
            }
            if (applied.Sum() != payment.Amount) valid = false;
            for (int i = 0; i < paid.Length; i++)
            {
                paid[i] += applied[i];
                if (paid[i] > net[i] || paid[i] < 0) valid = false;
            }
            if (payment.Id is Guid id) history[id] = applied;
        }
        return (net, paid, estimated && invoice.OutstandingAmount > 0 && invoice.PaidAmount > 0);
    }
}
