using System.Numerics;

namespace DentalManagement.Application.Invoices.VietQr;

internal static class TransferMemo
{
    private const string Alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    private const int Length = 25;

    public static string ForInvoice(Guid invoiceId)
    {
        Span<char> memo = stackalloc char[Length];
        var value = new BigInteger(invoiceId.ToByteArray(), isUnsigned: true);
        for (var index = Length - 1; index >= 0; index--)
        {
            value = BigInteger.DivRem(value, Alphabet.Length, out var digit);
            memo[index] = Alphabet[(int)digit];
        }
        return new string(memo);
    }

    public static Guid? InvoiceId(string? memo)
    {
        if (memo?.Length != Length) return null;
        var value = BigInteger.Zero;
        foreach (var character in memo)
        {
            var digit = Alphabet.IndexOf(char.ToUpperInvariant(character));
            if (digit < 0) return null;
            value = value * Alphabet.Length + digit;
        }
        Span<byte> bytes = stackalloc byte[16];
        bytes.Clear();
        return value.TryWriteBytes(bytes, out _, isUnsigned: true) ? new Guid(bytes) : null;
    }
}
