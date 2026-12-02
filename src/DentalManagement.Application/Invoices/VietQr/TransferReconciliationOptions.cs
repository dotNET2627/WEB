namespace DentalManagement.Application.Invoices.VietQr;

public sealed class TransferReconciliationOptions
{
    public const string SectionName = "TransferReconciliation";
    public Dictionary<string, TransferChannel> Channels { get; set; } = new(StringComparer.Ordinal);

    public TransferChannel? ForClinic(Guid clinicId) => Channels.Values.SingleOrDefault(channel => channel.ClinicId == clinicId);

    public bool IsValid() =>
        Channels.All(pair => pair.Key.Length is >= 1 and <= 60 && pair.Key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') &&
            pair.Value is { } channel && channel.IsValid()) &&
        Channels.Values.Select(channel => channel.ClinicId).Distinct().Count() == Channels.Count &&
        Channels.Values.Select(channel => (channel.BankBin, channel.AccountNumber)).Distinct().Count() == Channels.Count &&
        Channels.Values.Select(channel => channel.SigningKey).Distinct(StringComparer.OrdinalIgnoreCase).Count() == Channels.Count;
}

public sealed class TransferChannel
{
    public Guid ClinicId { get; set; }
    public string BankBin { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string AccountNumber { get; set; } = string.Empty;
    public string AccountName { get; set; } = string.Empty;
    public string SigningKey { get; set; } = string.Empty;

    public byte[]? GetKey() =>
        SigningKey is { Length: 64 } && SigningKey.All(Uri.IsHexDigit) ? Convert.FromHexString(SigningKey) : null;

    internal bool IsValid() => ClinicId != Guid.Empty &&
        BankBin is { Length: 6 } && BankBin.All(char.IsAsciiDigit) &&
        AccountNumber is { Length: >= 5 and <= 32 } && AccountNumber.All(char.IsAsciiDigit) &&
        !string.IsNullOrWhiteSpace(AccountName) && GetKey() is not null;
}
