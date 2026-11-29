using System.Text;

namespace DentalManagement.Domain.Patients;

public static class MobilePhone
{
    public static string? Normalize(string? value)
    {
        if (value is null || value.Length > 40) return null;
        var buffer = new StringBuilder(value.Length);
        foreach (var character in value.Trim())
        {
            if (char.IsAsciiDigit(character) || character == '+' && buffer.Length == 0)
                buffer.Append(character);
            else if (!char.IsWhiteSpace(character) && character is not ('-' or '.' or '(' or ')'))
                return null;
        }

        var number = buffer.ToString();
        if (number.StartsWith("+84", StringComparison.Ordinal)) number = "0" + number[3..];
        else if (number.StartsWith("84", StringComparison.Ordinal)) number = "0" + number[2..];
        if (number.Length != 10 || !number.All(char.IsAsciiDigit) || number[0] != '0') return null;
        var mobilePrefix = number[1] switch
        {
            '3' => number[2] is >= '2' and <= '9',
            '5' => number[2] is '5' or '6' or '8' or '9',
            '7' => number[2] is '0' or >= '6' and <= '9',
            '8' => number[2] is >= '1' and <= '9',
            '9' => true,
            _ => false
        };
        return mobilePrefix ? "+84" + number[1..] : null;
    }

    public static string Mask(string normalized) => $"0{normalized[3..6]} *** {normalized[^3..]}";
}
