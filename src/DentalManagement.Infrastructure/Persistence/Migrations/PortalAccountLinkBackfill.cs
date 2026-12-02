using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Migrations;

/// <summary>
/// Backfill liên kết tài khoản từ các trường danh tính cũ trong patientPortalAccess.
/// Chạy một lần, idempotent nhờ unique index (accountSubjectHash, patientId).
/// </summary>
public sealed class PortalAccountLinkBackfill(MongoDatabaseContext database)
{
    public async Task ApplyAsync(DateTimeOffset now, CancellationToken ct)
    {
        using var cursor = await database.PatientPortalAccess.Find(Builders<PatientPortalAccessDocument>.Filter
            .Where(doc => doc.EmailSubjectHash != null || doc.GoogleSubjectHash != null ||
                          doc.MicrosoftSubjectHash != null))
            .ToCursorAsync(ct);

        while (await cursor.MoveNextAsync(ct))
        {
            foreach (var access in cursor.Current)
            {
                await InsertAsync(access, access.EmailSubjectHash, PatientIdentityProvider.Email, now, ct);
                await InsertAsync(access, access.GoogleSubjectHash, PatientIdentityProvider.Google, now, ct);
                await InsertAsync(access, access.MicrosoftSubjectHash, PatientIdentityProvider.Microsoft, now, ct);
            }
        }
    }

    private async Task InsertAsync(PatientPortalAccessDocument access, string? subjectHash,
        PatientIdentityProvider provider, DateTimeOffset now, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(subjectHash)) return;
        try
        {
            await database.PatientAccountLinks.InsertOneAsync(new PatientAccountLinkDocument
            {
                Id = Guid.NewGuid(),
                AccountSubjectHash = subjectHash,
                Provider = provider,
                PatientId = access.PatientId,
                ClinicId = access.ClinicId,
                Relationship = PortalProfileRelationship.Self,
                CreatedAt = now.UtcDateTime,
                VerifiedAt = now.UtcDateTime
            }, cancellationToken: ct);
        }
        catch (MongoWriteException exception) when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            // Đã backfill trước đó.
        }
    }
}
