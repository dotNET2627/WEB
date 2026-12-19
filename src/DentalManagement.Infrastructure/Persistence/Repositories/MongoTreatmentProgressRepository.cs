using System.Text.RegularExpressions;
using DentalManagement.Application.Common;
using DentalManagement.Application.Patients;
using MongoDB.Driver;
using MongoDB.Driver.Linq;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoTreatmentProgressRepository(MongoDatabaseContext db, MongoSessionAccessor sessions)
    : ITreatmentProgressRepository
{
    internal const string Collection = "treatmentProgress";
    private IMongoCollection<TreatmentProgressEntry> Entries => db.Database.GetCollection<TreatmentProgressEntry>(Collection);
    private IClientSessionHandle Session => sessions.Current ?? throw new InvalidOperationException("A transaction is required.");

    public async Task<PagedResult<TreatmentWorkRow>> WorkAsync(Guid clinic, TreatmentWorkQuery query, CancellationToken ct)
    {
        var entries = sessions.Current is { } session ? Entries.AsQueryable(session) : Entries.AsQueryable();
        var progress = entries.Where(x => x.ClinicId == clinic);
        if (query.From is { } from) progress = progress.Where(x => x.Date >= from);
        if (query.To is { } to) progress = progress.Where(x => x.Date <= to);

        // Join the live patient directory before paging so removed and out-of-branch records never count.
        var rows = from entry in progress
                   join patient in db.Patients.AsQueryable() on entry.PatientId equals patient.Id
                   where !patient.IsDeleted && patient.Clinics.Any(c => c.ClinicId == clinic)
                   select new { entry, patient.FullName, patient.PatientCode };
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var pattern = Regex.Escape(query.Search);
            rows = query.Scope switch
            {
                "doctor" => rows.Where(x => Regex.IsMatch(x.entry.DoctorName!, pattern, RegexOptions.IgnoreCase)),
                "current" => rows.Where(x => Regex.IsMatch(x.entry.CurrentTreatment, pattern, RegexOptions.IgnoreCase)),
                "next" => rows.Where(x => Regex.IsMatch(x.entry.NextTreatment, pattern, RegexOptions.IgnoreCase)),
                _ => rows.Where(x => Regex.IsMatch(x.FullName, pattern, RegexOptions.IgnoreCase) ||
                    Regex.IsMatch(x.PatientCode!, pattern, RegexOptions.IgnoreCase))
            };
        }
        var total = await rows.LongCountAsync(ct);
        var sorted = query.Ascending
            ? rows.OrderBy(x => x.entry.Date).ThenBy(x => x.entry.CreatedAt).ThenBy(x => x.entry.Id)
            : rows.OrderByDescending(x => x.entry.Date).ThenByDescending(x => x.entry.CreatedAt).ThenByDescending(x => x.entry.Id);
        var page = await sorted.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize).ToListAsync(ct);

        var entryIds = page.Select(x => (Guid?)x.entry.Id).ToArray();
        var images = await db.MedicalImages.Find(image => image.ClinicId == clinic && entryIds.Contains(image.TreatmentProgressId))
            .SortBy(image => image.CreatedAt).ThenBy(image => image.Id)
            .Project(image => new { image.Id, image.PatientId, image.TreatmentProgressId, image.Title, image.ContentType })
            .ToListAsync(ct);
        var byEntry = images.ToLookup(image => (image.PatientId, image.TreatmentProgressId!.Value),
            image => new TreatmentWorkImage(image.Id, image.Title, image.ContentType,
                $"/api/v1/patients/{image.PatientId}/images/{image.Id}/content"));
        return new(page.Select(x => new TreatmentWorkRow(x.entry.Id, x.entry.PatientId, x.FullName, x.PatientCode,
            x.entry.DoctorName, x.entry.CurrentTreatment, x.entry.NextTreatment, x.entry.Date,
            byEntry[(x.entry.PatientId, x.entry.Id)].ToArray())).ToArray(),
            query.Page, query.PageSize, total);
    }

    public Task<List<TreatmentProgressEntry>> ListAsync(Guid clinic, Guid patient, CancellationToken ct)
    {
        var filter = Builders<TreatmentProgressEntry>.Filter.Where(x => x.ClinicId == clinic && x.PatientId == patient);
        var query = sessions.Current is { } session ? Entries.Find(session, filter) : Entries.Find(filter);
        return query.SortByDescending(x => x.Date).ThenByDescending(x => x.CreatedAt).ToListAsync(ct);
    }

    public async Task<TreatmentProgressEntry?> FindAsync(Guid clinic, Guid patient, Guid id, CancellationToken ct)
    {
        var filter = Builders<TreatmentProgressEntry>.Filter.Where(x => x.ClinicId == clinic && x.PatientId == patient && x.Id == id);
        var query = sessions.Current is { } session ? Entries.Find(session, filter) : Entries.Find(filter);
        return await query.FirstOrDefaultAsync(ct);
    }

    public Task AddAsync(TreatmentProgressEntry entry, CancellationToken ct) =>
        Entries.InsertOneAsync(Session, entry, cancellationToken: ct);

    public async Task<bool> ReplaceAsync(TreatmentProgressEntry entry, Guid version, CancellationToken ct) =>
        (await Entries.ReplaceOneAsync(Session, x => x.ClinicId == entry.ClinicId && x.PatientId == entry.PatientId &&
            x.Id == entry.Id && x.Version == version, entry, cancellationToken: ct)).MatchedCount == 1;

    public async Task<bool> DeleteAsync(Guid clinic, Guid patient, Guid id, Guid version, CancellationToken ct) =>
        (await Entries.DeleteOneAsync(Session, x => x.ClinicId == clinic && x.PatientId == patient &&
            x.Id == id && x.Version == version, cancellationToken: ct)).DeletedCount == 1;
}
