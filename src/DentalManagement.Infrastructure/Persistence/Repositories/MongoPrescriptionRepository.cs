using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Prescriptions;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPrescriptionRepository(MongoDatabaseContext context, MongoSessionAccessor sessions)
    : IPrescriptionRepository
{
    public async Task<Prescription?> GetAsync(Guid clinicId, Guid patientId, Guid id, CancellationToken ct)
    {
        var filter = Builders<PrescriptionDocument>.Filter.Where(
            doc => doc.ClinicId == clinicId && doc.PatientId == patientId && doc.Id == id);
        var query = sessions.Current is { } session
            ? context.Prescriptions.Find(session, filter)
            : context.Prescriptions.Find(filter);
        var result = await query.FirstOrDefaultAsync(ct);
        return result is null ? null : ToDomain(result);
    }

    public async Task<PagedResult<Prescription>> ListAsync(
        Guid clinicId, Guid patientId, Guid? draftDoctorId, PagedQuery query, CancellationToken ct, bool issuedOnly = false,
        Guid? draftCreatorId = null)
    {
        var builder = Builders<PrescriptionDocument>.Filter;
        var visibility = builder.Ne(doc => doc.Status, nameof(PrescriptionStatus.Draft));
        if (draftDoctorId is { } doctorId)
            visibility |= builder.Eq(doc => doc.DoctorId, doctorId) | builder.Eq(doc => doc.DoctorId, null);
        if (draftCreatorId is { } creator)
            visibility |= builder.Eq(doc => doc.CreatedBy, creator) & builder.Eq(doc => doc.DoctorId, null);
        if (issuedOnly)
            visibility = builder.In(doc => doc.Status, [nameof(PrescriptionStatus.Issued), nameof(PrescriptionStatus.Dispensed)]);
        var filter = builder.Eq(doc => doc.ClinicId, clinicId) & builder.Eq(doc => doc.PatientId, patientId) & visibility;
        var page = query.NormalizedPage;
        var size = query.NormalizedPageSize;
        var matches = sessions.Current is { } session ? context.Prescriptions.Find(session, filter) : context.Prescriptions.Find(filter);
        var total = await matches.CountDocumentsAsync(ct);
        var documents = await matches.SortByDescending(doc => doc.CreatedAt)
            .ThenByDescending(doc => doc.Id).Skip((page - 1) * size).Limit(size).ToListAsync(ct);
        return new(documents.Select(ToDomain).ToArray(), page, size, total);
    }

    public async Task<PagedResult<Prescription>> ListAllAsync(
        Guid clinicId, Guid? patientId, Guid? doctorId, string? status, PagedQuery query, CancellationToken ct,
        Guid? draftCreatorId, bool canReview)
    {
        var builder = Builders<PrescriptionDocument>.Filter;
        var filter = builder.Eq(doc => doc.ClinicId, clinicId);
        if (!canReview)
            filter &= builder.Ne(doc => doc.DoctorId, null) | builder.Eq(doc => doc.CreatedBy, draftCreatorId);
        if (patientId is { } pid)
            filter &= builder.Eq(doc => doc.PatientId, pid);
        if (doctorId is { } did)
            filter &= builder.Eq(doc => doc.DoctorId, did);
        if (!string.IsNullOrWhiteSpace(status))
            filter &= builder.Eq(doc => doc.Status, status);
        var page = query.NormalizedPage;
        var size = query.NormalizedPageSize;
        var total = await context.Prescriptions.CountDocumentsAsync(filter, cancellationToken: ct);
        var documents = await context.Prescriptions.Find(filter).SortByDescending(doc => doc.CreatedAt)
            .ThenByDescending(doc => doc.Id).Skip((page - 1) * size).Limit(size).ToListAsync(ct);
        return new(documents.Select(ToDomain).ToArray(), page, size, total);
    }

    public Task AddAsync(Prescription prescription, CancellationToken ct) =>
        sessions.Current is { } session
            ? context.Prescriptions.InsertOneAsync(session, ToDocument(prescription), cancellationToken: ct)
            : context.Prescriptions.InsertOneAsync(ToDocument(prescription), cancellationToken: ct);

    public async Task DeleteDraftAsync(Guid clinicId, Guid patientId, Guid id, CancellationToken ct)
    {
        var session = sessions.Current ?? throw new InvalidOperationException("Prescription deletion requires a transaction.");
        var result = await context.Prescriptions.DeleteOneAsync(session,
            doc => doc.Id == id && doc.ClinicId == clinicId && doc.PatientId == patientId &&
                doc.Status == nameof(PrescriptionStatus.Draft), cancellationToken: ct);
        if (result.DeletedCount != 1) throw new InvalidOperationException("The draft no longer exists.");
    }

    public async Task ReplaceAsync(Prescription prescription, CancellationToken ct)
    {
        var session = sessions.Current ?? throw new InvalidOperationException("Prescription updates require a MongoDB transaction.");
        await context.Prescriptions.ReplaceOneAsync(session,
            doc => doc.Id == prescription.Id && doc.ClinicId == prescription.ClinicId,
            ToDocument(prescription), cancellationToken: ct);
    }

    private static PrescriptionDocument ToDocument(Prescription prescription) => new()
    {
        Id = prescription.Id,
        ClinicId = prescription.ClinicId,
        PatientId = prescription.PatientId,
        DoctorId = prescription.DoctorId,
        CreatedBy = prescription.CreatedBy,
        AppointmentId = prescription.AppointmentId,
        TreatmentProgressId = prescription.TreatmentProgressId,
        Header = prescription.Header,
        Status = prescription.Status.ToString(),
        Diagnosis = prescription.Diagnosis,
        Notes = prescription.Notes,
        Lines = prescription.Lines.Select(line => new PrescriptionLineDocument(
            line.InventoryItemId, line.Name, line.Unit, line.Quantity, line.Dosage, line.Instructions, line.Directions)).ToArray(),
        CreatedAt = prescription.CreatedAt,
        UpdatedAt = prescription.UpdatedAt,
        IssuedAt = prescription.IssuedAt,
        DispensedAt = prescription.DispensedAt,
        DispensedBy = prescription.DispensedBy,
        StockPosted = prescription.StockPosted,
        SharedIssueId = prescription.SharedIssueId
    };

    private static Prescription ToDomain(PrescriptionDocument doc) =>
        Prescription.Restore(doc.Id, doc.ClinicId, doc.PatientId, doc.DoctorId, doc.AppointmentId,
            Enum.Parse<PrescriptionStatus>(doc.Status), doc.Diagnosis, doc.Notes,
            doc.Lines.Select(line => new PrescriptionLine(
                line.InventoryItemId, line.Name, line.Unit, line.Quantity, line.Dosage, line.Instructions, line.Directions)).ToArray(),
            doc.CreatedAt, doc.UpdatedAt, doc.IssuedAt, doc.DispensedAt, doc.DispensedBy, doc.TreatmentProgressId, doc.CreatedBy, doc.Header, doc.StockPosted, doc.SharedIssueId);
}
