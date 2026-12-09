using System.Text.RegularExpressions;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Patients;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Migrations;

/// <summary>
/// Chuyển hồ sơ bệnh nhân cũ (một chi nhánh) sang định danh toàn chuỗi.
/// Idempotent: bỏ qua document đã có clinics[], dedup mã trước khi tạo unique index.
/// </summary>
public sealed class GlobalPatientBackfill(
    MongoDatabaseContext database,
    IPatientCodeGenerator codes)
{
    public async Task ApplyAsync(CancellationToken ct)
    {
        var patients = database.Patients;

        // 1. Bỏ unique index cũ (clinicId, patientCode).
        try
        {
            await patients.Indexes.DropOneAsync("uq_patients_clinic_patient_code", ct);
        }
        catch (MongoCommandException exception) when (exception.Code == 27)
        {
            // Index không còn.
        }

        // 2. Khởi tạo counter từ các mã BN-###### đã có.
        await SeedCounterAsync(ct);

        // 3. Backfill các document chưa có membership.
        var pendingFilter = Builders<PatientDocument>.Filter.Or(
            Builders<PatientDocument>.Filter.Exists("clinics", false),
            Builders<PatientDocument>.Filter.Size("clinics", 0));

        var pending = await patients.Find(pendingFilter)
            .SortBy(document => document.CreatedAt)
            .ThenBy(document => document.Id)
            .ToListAsync(ct);

        var all = await patients.Find(Builders<PatientDocument>.Filter.Empty).ToListAsync(ct);
        var counts = all
            .Where(document => !string.IsNullOrWhiteSpace(document.PatientCode))
            .GroupBy(document => document.PatientCode!.Trim(), StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.Count(), StringComparer.OrdinalIgnoreCase);
        var claimed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var patientDocument in pending)
        {
            if (patientDocument.ClinicId is not { } clinicId) continue;

            var legacyCode = patientDocument.PatientCode?.Trim();
            var code = !string.IsNullOrWhiteSpace(legacyCode) &&
                       counts.GetValueOrDefault(legacyCode) == 1 &&
                       claimed.Add(legacyCode)
                ? legacyCode
                : await NextUniqueAsync(claimed, ct);

            var membership = new PatientClinicMembershipDocument(
                clinicId,
                legacyCode,
                DateOnly.FromDateTime(patientDocument.CreatedAt.UtcDateTime),
                patientDocument.CreatedAt);

            var update = Builders<PatientDocument>.Update
                .Set(item => item.PatientCode, code)
                .Set(item => item.Source, PatientSource.Staff)
                .Set(item => item.VerificationStatus, PatientVerificationStatus.Verified)
                .Set(item => item.VerifiedAt, patientDocument.UpdatedAt)
                .Set(item => item.PhoneNormalized, MobilePhone.Normalize(patientDocument.PhoneNumber))
                .Set(item => item.Clinics, new[] { membership });

            await patients.UpdateOneAsync(
                item => item.Id == patientDocument.Id, update, cancellationToken: ct);
        }

        // 4. Chống trùng mã nếu migration bị chạy lại giữa chừng.
        await DeduplicateCodesAsync(ct);

        // 5. Tạo unique index toàn cục sau cùng.
        await patients.Indexes.CreateOneAsync(
            new CreateIndexModel<PatientDocument>(
                Builders<PatientDocument>.IndexKeys.Ascending(document => document.PatientCode),
                new CreateIndexOptions<PatientDocument>
                {
                    Unique = true,
                    Name = "uq_patients_patient_code",
                    PartialFilterExpression = Builders<PatientDocument>.Filter
                        .Type(document => document.PatientCode, BsonType.String)
                }),
            cancellationToken: ct);
    }

    private async Task SeedCounterAsync(CancellationToken ct)
    {
        var existing = await database.Patients
            .Find(Builders<PatientDocument>.Filter.Ne(document => document.PatientCode, null))
            .Project(document => document.PatientCode)
            .ToListAsync(ct);

        var max = 0L;
        foreach (var code in existing)
        {
            var match = Regex.Match(code ?? string.Empty, @"^BN-(\d{6})$");
            if (match.Success && long.TryParse(match.Groups[1].Value, out var value))
                max = Math.Max(max, value);
        }

        var counters = database.GetCollection<BsonDocument>(CollectionNames.Counters);
        await counters.UpdateOneAsync(
            Builders<BsonDocument>.Filter.Eq("_id", "patientCode"),
            Builders<BsonDocument>.Update.Max("seq", max),
            new UpdateOptions { IsUpsert = true },
            ct);
    }

    private async Task DeduplicateCodesAsync(CancellationToken ct)
    {
        var documents = await database.Patients
            .Find(Builders<PatientDocument>.Filter.Empty)
            .SortBy(document => document.CreatedAt)
            .ThenBy(document => document.Id)
            .ToListAsync(ct);

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var patientDocument in documents)
        {
            // Legacy docs thiếu verificationStatus nhưng đã có mã được coi là Verified (xem mapper).
            if (patientDocument.VerificationStatus == PatientVerificationStatus.Pending &&
                string.IsNullOrWhiteSpace(patientDocument.PatientCode))
            {
                continue;
            }

            var code = patientDocument.PatientCode?.Trim();
            if (!string.IsNullOrWhiteSpace(code) && seen.Add(code)) continue;

            var replacement = await NextUniqueAsync(seen, ct);
            await database.Patients.UpdateOneAsync(
                item => item.Id == patientDocument.Id,
                Builders<PatientDocument>.Update.Set(item => item.PatientCode, replacement),
                cancellationToken: ct);
        }
    }

    private async Task<string> NextUniqueAsync(HashSet<string> claimed, CancellationToken ct)
    {
        while (true)
        {
            var code = await codes.NextAsync(ct);
            if (claimed.Add(code)) return code;
        }
    }
}
