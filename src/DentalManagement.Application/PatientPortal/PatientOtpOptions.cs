namespace DentalManagement.Application.PatientPortal;

public sealed class PatientOtpOptions
{
    public const string SectionName = "PatientOtp";
    public string? CodeKey { get; set; }
    public string? RelayUrl { get; set; }
    public string? RelayToken { get; set; }

    public bool Enabled => RelayAddress is not null && Key is not null && RelayToken is { Length: >= 16 and <= 512 } &&
        RelayToken.All(c => c is >= '!' and <= '~');
    public bool Configured => !(string.IsNullOrWhiteSpace(RelayUrl) && string.IsNullOrWhiteSpace(CodeKey) && string.IsNullOrWhiteSpace(RelayToken));
    public Uri? RelayAddress => Uri.TryCreate(RelayUrl, UriKind.Absolute, out var uri) && string.IsNullOrEmpty(uri.UserInfo) &&
        string.IsNullOrEmpty(uri.Fragment) && string.IsNullOrEmpty(uri.Query) ? uri : null;
    public byte[]? Key => CodeKey is { Length: 64 } && CodeKey.All(Uri.IsHexDigit) ? Convert.FromHexString(CodeKey) : null;
}
