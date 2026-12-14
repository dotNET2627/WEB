using System.Text.RegularExpressions;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Application.Patients;
using DentalManagement.Domain.Patients;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientRepository(
    MongoDatabaseContext context, MongoSessionAccessor sessionAccessor, ITransactionRunner transactions,
    IPatientPortalAccessRepository portalAccess) : IPatientRepository
{
    private static FilterDefinition<PatientDocument> ById(Guid id) =>
        Builders<PatientDocument>.Filter.Eq(x => x.Id, id) &
        Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true);

    private static FilterDefinition<PatientDocument> Active(Guid clinicId) =>
        Builders<PatientDocument>.Filter.ElemMatch(
            "clinics",
            Builders<PatientClinicMembershipDocument>.Filter.Eq(clinic => clinic.ClinicId, clinicId)) &
        Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true);

    public async Task<Patient?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var document = await context.Patients.Find(ById(id))
            .FirstOrDefaultAsync(cancellationToken);
        return document is null ? null : PatientDocumentMapper.ToDomain(document);
    }

    public async Task<Patient?> GetByIdAsync(Guid clinicId, Guid id, CancellationToken cancellationToken)
    {
        var filter = Active(clinicId) & Builders<PatientDocument>.Filter.Eq(x => x.Id, id);
        var find = sessionAccessor.Current is { } session ? context.Patients.Find(session, filter) : context.Patients.Find(filter);
        var document = await find.FirstOrDefaultAsync(cancellationToken);
        return document is null ? null : PatientDocumentMapper.ToDomain(document);
    }

    public async Task<PagedResult<Patient>> GetPageAsync(
        Guid clinicId, PagedQuery paging, string? search, CancellationToken cancellationToken)
    {
        var filter = Active(clinicId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            // Treat input as literal text, not as a client-supplied regular expression.
            var pattern = new BsonRegularExpression(Regex.Escape(search.Trim()), "i");
            var builder = Builders<PatientDocument>.Filter;
            filter &= builder.Regex(x => x.FullName, pattern) |
                      builder.Regex(x => x.PatientCode, pattern) |
                      builder.Regex(x => x.PhoneNumber, pattern) |
                      builder.Regex(x => x.Email, pattern) |
                      builder.Regex("clinics.legacyPatientCode", pattern);
        }
        var page = paging.NormalizedPage;
        var size = paging.NormalizedPageSize;
        var skip = checked((page - 1) * size);
        var total = await context.Patients.CountDocumentsAsync(filter, cancellationToken: cancellationToken);
        var documents = await context.Patients.Find(filter)
            .SortByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
            .Skip(skip).Limit(size).ToListAsync(cancellationToken);
        return new PagedResult<Patient>(documents.Select(PatientDocumentMapper.ToDomain).ToArray(), page, size, total);
    }

    public async Task<IReadOnlyList<Patient>> GetByIdsAsync(
        Guid clinicId,
        IEnumerable<Guid> ids,
        CancellationToken cancellationToken)
    {
        var idList = ids.ToList();
        if (idList.Count == 0) return [];

        var filter = Active(clinicId) & Builders<PatientDocument>.Filter.In(d => d.Id, idList);
        var documents = await context.Patients.Find(filter).ToListAsync(cancellationToken);
        return documents.Select(PatientDocumentMapper.ToDomain).ToList();
    }

    // Deleted records retain their codes to avoid reassigning an existing medical identity.
    public Task<bool> PatientCodeExistsAsync(string patientCode, CancellationToken cancellationToken) =>
        context.Patients.Find(x => x.PatientCode == patientCode.Trim())
            .AnyAsync(cancellationToken);

    public async Task<bool> SetMissingEmailAsync(Guid id, string email, CancellationToken ct)
    {
        var session = sessionAccessor.Current ?? throw new InvalidOperationException("Email confirmation requires a transaction.");
        var result = await context.Patients.UpdateOneAsync(session, ById(id) & Builders<PatientDocument>.Filter.Eq(d => d.Email, null),
            Builders<PatientDocument>.Update.Set(d => d.Email, email).Set(d => d.UpdatedAt, DateTimeOffset.UtcNow), cancellationToken: ct);
        return result.ModifiedCount == 1;
    }

    public async Task<Patient?> FindByCodeAsync(string code, CancellationToken ct)
    {
        var matches = await context.Patients.Find(p => p.PatientCode == code && !p.IsDeleted)
            .Limit(2).ToListAsync(ct);
        return matches.Count == 1 ? PatientDocumentMapper.ToDomain(matches[0]) : null;
    }

    public async Task<Patient?> FindByPhoneAndDateOfBirthAsync(
        string phoneNumber, DateOnly dateOfBirth, CancellationToken cancellationToken)
    {
        var normalized = MobilePhone.Normalize(phoneNumber);
        if (normalized is null) return null;

        var filter = Builders<PatientDocument>.Filter.Eq(x => x.PhoneNormalized, normalized) &
                     Builders<PatientDocument>.Filter.Eq(x => x.DateOfBirth, dateOfBirth) &
                     Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true);

        var document = await context.Patients.Find(filter).FirstOrDefaultAsync(cancellationToken);
        return document is null ? null : PatientDocumentMapper.ToDomain(document);
    }

    public async Task AddAsync(Patient patient, CancellationToken cancellationToken)
    {
        var document = PatientDocumentMapper.ToDocument(patient);
        try
        {
            if (sessionAccessor.Current is { } session)
                await context.Patients.InsertOneAsync(session, document, cancellationToken: cancellationToken);
            else
                await context.Patients.InsertOneAsync(document, cancellationToken: cancellationToken);
        }
        catch (MongoWriteException ex) when (ex.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicatePatientCodeException(ex);
        }
    }

    public Task<bool> UpdateProfileAsync(Patient patient, CancellationToken cancellationToken, Guid? assignmentClinicId = null) =>
        sessionAccessor.Current is { } session
            ? UpdateProfileAsync(session, patient, assignmentClinicId, cancellationToken)
            : transactions.ExecuteAsync(ct => UpdateProfileAsync(sessionAccessor.Current!, patient, assignmentClinicId, ct), cancellationToken);

    private async Task<bool> UpdateProfileAsync(IClientSessionHandle session, Patient patient, Guid? assignmentClinicId, CancellationToken cancellationToken)
    {
        // Update only profile fields, preserving medical history, createdAt and deletion state.
        var filter = ById(patient.Id);
        var update = Builders<PatientDocument>.Update
            .Set(x => x.FullName, patient.FullName)
            .Set(x => x.PatientCode, patient.PatientCode)
            .Set(x => x.PhoneNumber, patient.PhoneNumber)
            .Set(x => x.Email, patient.Email)
            .Set(x => x.PhoneNormalized, MobilePhone.Normalize(patient.PhoneNumber))
            .Set(x => x.DateOfBirth, patient.DateOfBirth)
            .Set(x => x.UpdatedAt, patient.UpdatedAt);
        if (assignmentClinicId is { } branchId)
        {
            var doctorId = patient.Clinics.Single(c => c.ClinicId == branchId).PrimaryDoctorId;
            filter &= Active(branchId);
            update = update.Set("clinics.$.primaryDoctorId", doctorId);
        }
        try
        {
            var previous = await context.Patients.FindOneAndUpdateAsync(session, filter, update, cancellationToken: cancellationToken);
            if (previous is null) return false;
            if (previous.Email != patient.Email || previous.DateOfBirth != patient.DateOfBirth)
            {
                // Pending codes and direct portal sessions belong to the previous contact data.
                await context.PatientPortalAccess.UpdateOneAsync(session, p => p.PatientId == patient.Id,
                    Builders<PatientPortalAccessDocument>.Update.Unset(p => p.LoginCodeHash).Unset(p => p.LoginCodeSentAt)
                        .Unset(p => p.SessionHash).Unset(p => p.SessionExpiresAt)
                        .Unset(p => p.ApprovedEmailHash).Unset(p => p.EmailApprovalUntil)
                        .Unset(p => p.InviteHash).Unset(p => p.InviteExpiresAt), cancellationToken: cancellationToken);
            }
            if (MobilePhone.Normalize(previous.PhoneNumber) != MobilePhone.Normalize(patient.PhoneNumber))
            {
                var clinicIds = previous.Clinics?.Select(clinic => clinic.ClinicId).ToList() ?? [];
                if (clinicIds.Count == 0 && previous.ClinicId is { } legacyClinicId)
                    clinicIds.Add(legacyClinicId);

                foreach (var clinicId in clinicIds)
                    await portalAccess.ClearOtpContactAsync(new(patient.Id, clinicId), cancellationToken);
            }
            return true;
        }
        catch (MongoCommandException ex) when (ex.Code == 11000)
        {
            throw new DuplicatePatientCodeException(ex);
        }
        catch (MongoWriteException ex) when (ex.WriteError.Category == ServerErrorCategory.DuplicateKey)
        {
            throw new DuplicatePatientCodeException(ex);
        }
    }

    public async Task<bool> UpdateMedicalHistoryAsync(Patient patient, CancellationToken cancellationToken)
    {
        var filter = ById(patient.Id);

        var current = sessionAccessor.Current is { } getSession
            ? await context.Patients.Find(getSession, filter).FirstOrDefaultAsync(cancellationToken)
            : await context.Patients.Find(filter).FirstOrDefaultAsync(cancellationToken);

        if (current is null)
            return false;

        var currentHistory = current.MedicalHistory ?? [];
        var targetHistory = patient.MedicalHistory;

        // If an item was appended (AddMedicalHistory): perform atomic $push without risking overwriting other items
        if (targetHistory.Count == currentHistory.Count + 1)
        {
            var newItem = targetHistory.Last();
            var doc = new MedicalHistoryDocument(newItem.Type, newItem.Name, newItem.Severity, newItem.Note, newItem.UpdatedAt);
            var pushUpdate = Builders<PatientDocument>.Update
                .Push(x => x.MedicalHistory, doc)
                .Set(x => x.UpdatedAt, newItem.UpdatedAt);

            var result = sessionAccessor.Current is { } pushSession
                ? await context.Patients.UpdateOneAsync(pushSession, filter, pushUpdate, cancellationToken: cancellationToken)
                : await context.Patients.UpdateOneAsync(filter, pushUpdate, cancellationToken: cancellationToken);

            return result.MatchedCount > 0;
        }

        // For item removals or updates: use optimistic concurrency control based on UpdatedAt
        var history = targetHistory
            .Select(item => new MedicalHistoryDocument(item.Type, item.Name, item.Severity, item.Note, item.UpdatedAt))
            .ToArray();
        var update = Builders<PatientDocument>.Update
            .Set(x => x.MedicalHistory, history)
            .Set(x => x.UpdatedAt, DateTimeOffset.UtcNow);

        var occFilter = filter & Builders<PatientDocument>.Filter.Eq(x => x.UpdatedAt, current.UpdatedAt);

        var occResult = sessionAccessor.Current is { } occSession
            ? await context.Patients.UpdateOneAsync(occSession, occFilter, update, cancellationToken: cancellationToken)
            : await context.Patients.UpdateOneAsync(occFilter, update, cancellationToken: cancellationToken);

        if (occResult.MatchedCount > 0)
            return true;

        var fallbackResult = sessionAccessor.Current is { } historySession
            ? await context.Patients.UpdateOneAsync(historySession, filter, update, cancellationToken: cancellationToken)
            : await context.Patients.UpdateOneAsync(filter, update, cancellationToken: cancellationToken);

        return fallbackResult.MatchedCount > 0;
    }

    public async Task<bool> UpdateOdontogramAsync(Patient patient, CancellationToken cancellationToken)
    {
        var filter = ById(patient.Id);

        var current = sessionAccessor.Current is { } getSession
            ? await context.Patients.Find(getSession, filter).FirstOrDefaultAsync(cancellationToken)
            : await context.Patients.Find(filter).FirstOrDefaultAsync(cancellationToken);

        if (current is null)
            return false;

        var currentTeeth = current.Teeth ?? [];
        var targetTeeth = patient.Teeth;

        var currentMap = currentTeeth.ToDictionary(t => t.ToothNumber);
        var targetMap = targetTeeth.ToDictionary(t => t.ToothNumber);

        // Identify only teeth that were removed, added, or modified
        var removedToothNumbers = currentMap.Keys.Where(k => !targetMap.ContainsKey(k)).ToList();
        var upsertedTeeth = targetMap.Values.Where(t =>
        {
            if (!currentMap.TryGetValue(t.ToothNumber, out var existing))
                return true;

            return existing.Condition != t.Condition.ToToken()
                || existing.Note != t.Note
                || existing.UpdatedBy != t.UpdatedBy
                || !existing.Surfaces.SequenceEqual(t.Surfaces.Select(s => s.ToToken()));
        }).ToList();

        // If no teeth changed, return success (idempotent)
        if (removedToothNumbers.Count == 0 && upsertedTeeth.Count == 0)
            return true;

        var updatedAt = DateTimeOffset.UtcNow;

        // Atomic array removal for removed teeth (marked healthy)
        foreach (var toothNumber in removedToothNumbers)
        {
            var pullUpdate = Builders<PatientDocument>.Update
                .PullFilter(x => x.Teeth, t => t.ToothNumber == toothNumber)
                .Set(x => x.UpdatedAt, updatedAt);

            if (sessionAccessor.Current is { } session)
                await context.Patients.UpdateOneAsync(session, filter, pullUpdate, cancellationToken: cancellationToken);
            else
                await context.Patients.UpdateOneAsync(filter, pullUpdate, cancellationToken: cancellationToken);
        }

        // Atomic array upsert for modified/added teeth without touching untouched teeth
        foreach (var tooth in upsertedTeeth)
        {
            var toothDoc = new ToothConditionDocument(
                tooth.ToothNumber,
                tooth.Condition.ToToken(),
                tooth.Surfaces.Select(surface => surface.ToToken()).ToArray(),
                tooth.Note,
                tooth.UpdatedAt,
                tooth.UpdatedBy);

            var pullExisting = Builders<PatientDocument>.Update.PullFilter(x => x.Teeth, t => t.ToothNumber == tooth.ToothNumber);
            var pushNew = Builders<PatientDocument>.Update
                .Push(x => x.Teeth, toothDoc)
                .Set(x => x.UpdatedAt, updatedAt);

            if (sessionAccessor.Current is { } session)
            {
                await context.Patients.UpdateOneAsync(session, filter, pullExisting, cancellationToken: cancellationToken);
                await context.Patients.UpdateOneAsync(session, filter, pushNew, cancellationToken: cancellationToken);
            }
            else
            {
                await context.Patients.UpdateOneAsync(filter, pullExisting, cancellationToken: cancellationToken);
                await context.Patients.UpdateOneAsync(filter, pushNew, cancellationToken: cancellationToken);
            }
        }

        return true;
    }

    public Task<bool> SoftDeleteAsync(Guid clinicId, Guid id, CancellationToken cancellationToken) =>
        sessionAccessor.Current is { } session
            ? SoftDeleteAsync(session, clinicId, id, cancellationToken)
            : transactions.ExecuteAsync(ct => SoftDeleteAsync(sessionAccessor.Current!, clinicId, id, ct), cancellationToken);

    private async Task<bool> SoftDeleteAsync(IClientSessionHandle session, Guid clinicId, Guid id, CancellationToken cancellationToken)
    {
        var filter = Active(clinicId) & Builders<PatientDocument>.Filter.Eq(x => x.Id, id);
        var now = DateTimeOffset.UtcNow;
        var pull = Builders<PatientDocument>.Update
            .PullFilter(x => x.Clinics, clinic => clinic.ClinicId == clinicId)
            .Set(x => x.UpdatedAt, now);

        var result = await context.Patients.UpdateOneAsync(session, filter, pull, cancellationToken: cancellationToken);
        if (result.MatchedCount == 0) return false;

        // A global patient is only soft-deleted when no clinic membership remains.
        await context.Patients.UpdateOneAsync(
            session,
            ById(id) & Builders<PatientDocument>.Filter.Size(x => x.Clinics, 0),
            Builders<PatientDocument>.Update
                .Set(x => x.IsDeleted, true)
                .Set(x => x.UpdatedAt, now),
            cancellationToken: cancellationToken);

        await portalAccess.RevokeAsync(new(id, clinicId), cancellationToken);
        return true;
    }

    public async Task<bool> AddClinicAsync(
        Guid patientId,
        PatientClinicMembership membership,
        CancellationToken cancellationToken)
    {
        var filter = Builders<PatientDocument>.Filter.Eq(x => x.Id, patientId) &
                     Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true) &
                     Builders<PatientDocument>.Filter.Not(
                         Builders<PatientDocument>.Filter.ElemMatch(
                             "clinics",
                             Builders<PatientClinicMembershipDocument>.Filter.Eq(
                                 clinic => clinic.ClinicId, membership.ClinicId)));

        var update = Builders<PatientDocument>.Update
            .Push(x => x.Clinics, new PatientClinicMembershipDocument(
                membership.ClinicId,
                membership.LegacyPatientCode,
                membership.FirstVisitAt,
                membership.AddedAt) { PrimaryDoctorId = membership.PrimaryDoctorId })
            .Set(x => x.UpdatedAt, membership.AddedAt);

        var result = sessionAccessor.Current is { } session
            ? await context.Patients.UpdateOneAsync(session, filter, update, cancellationToken: cancellationToken)
            : await context.Patients.UpdateOneAsync(filter, update, cancellationToken: cancellationToken);

        return result.ModifiedCount > 0;
    }

    public async Task<bool> UpdateVerificationAsync(Patient patient, CancellationToken cancellationToken)
    {
        var filter = Builders<PatientDocument>.Filter.Eq(x => x.Id, patient.Id) &
                     Builders<PatientDocument>.Filter.Eq(x => x.VerificationStatus, PatientVerificationStatus.Pending) &
                     Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true);

        var update = Builders<PatientDocument>.Update
            .Set(x => x.VerificationStatus, PatientVerificationStatus.Verified)
            .Set(x => x.PatientCode, patient.PatientCode)
            .Set(x => x.VerifiedAt, patient.VerifiedAt)
            .Set(x => x.VerifiedBy, patient.VerifiedBy)
            .Set(x => x.UpdatedAt, patient.UpdatedAt);

        var result = sessionAccessor.Current is { } session
            ? await context.Patients.UpdateOneAsync(session, filter, update, cancellationToken: cancellationToken)
            : await context.Patients.UpdateOneAsync(filter, update, cancellationToken: cancellationToken);

        return result.ModifiedCount > 0;
    }

    public async Task ReplaceAsync(Patient patient, CancellationToken cancellationToken)
    {
        var document = PatientDocumentMapper.ToDocument(patient);
        var filter = ById(patient.Id);
        if (sessionAccessor.Current is { } session)
            await context.Patients.ReplaceOneAsync(session, filter, document, cancellationToken: cancellationToken);
        else
            await context.Patients.ReplaceOneAsync(filter, document, cancellationToken: cancellationToken);
    }
}
