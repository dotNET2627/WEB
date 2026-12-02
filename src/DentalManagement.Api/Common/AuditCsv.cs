using System.Text;
using DentalManagement.Domain.Auditing;

namespace DentalManagement.Api.Common;

internal static class AuditCsv
{
    public static byte[] Encode(IEnumerable<AuditEntry> entries)
    {
        var csv = new StringBuilder("\uFEFFId,OccurredAtUtc,ActorId,ClinicId,Operation,Entity,EntityId\r\n");
        foreach (var entry in entries)
        {
            var fields = new[]
            {
                entry.Id.ToString(),
                entry.OccurredAt.UtcDateTime.ToString("O"),
                entry.ActorId == Guid.Empty ? null : entry.ActorId.ToString(),
                entry.ClinicId?.ToString(),
                entry.Operation,
                entry.Entity,
                entry.EntityId?.ToString()
            };

            csv.AppendJoin(',', fields.Select(Escape)).Append("\r\n");
        }
        return Encoding.UTF8.GetBytes(csv.ToString());
    }

    private static string Escape(string? value)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;
        var first = value.AsSpan().TrimStart();
        if (first.Length > 0 && first[0] is '=' or '+' or '-' or '@')
            value = "'" + value;
        return $"\"{value.Replace("\"", "\"\"")}\"";
    }
}
