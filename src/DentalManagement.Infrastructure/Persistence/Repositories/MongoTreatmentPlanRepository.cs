using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Persistence.Documents;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoTreatmentPlanRepository : ITreatmentPlanRepository
{
    private readonly MongoDatabaseContext _context;
    private readonly MongoSessionAccessor _sessionAccessor;

    public MongoTreatmentPlanRepository(MongoDatabaseContext context, MongoSessionAccessor sessionAccessor)
    {
        _context = context;
        _sessionAccessor = sessionAccessor;
    }

    public async Task<TreatmentPlan?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var filter = Builders<TreatmentPlanDocument>.Filter.Eq(d => d.Id, id);

        var doc = _sessionAccessor.Current is { } session
            ? await _context.TreatmentPlans.Find(session, filter).FirstOrDefaultAsync(cancellationToken)
            : await _context.TreatmentPlans.Find(filter).FirstOrDefaultAsync(cancellationToken);

        return doc is null ? null : TreatmentPlanDocumentMapper.ToDomain(doc);
    }

    public async Task<IReadOnlyList<TreatmentPlan>> GetByIdsAsync(Guid clinicId, IEnumerable<Guid> ids, CancellationToken cancellationToken)
    {
        var planIds = ids.Distinct().ToArray();
        if (planIds.Length == 0) return [];

        var filter = Builders<TreatmentPlanDocument>.Filter.And(
            Builders<TreatmentPlanDocument>.Filter.Eq(d => d.ClinicId, clinicId),
            Builders<TreatmentPlanDocument>.Filter.In(d => d.Id, planIds));

        var docs = _sessionAccessor.Current is { } session
            ? await _context.TreatmentPlans.Find(session, filter).ToListAsync(cancellationToken)
            : await _context.TreatmentPlans.Find(filter).ToListAsync(cancellationToken);

        return docs.Select(TreatmentPlanDocumentMapper.ToDomain).ToList();
    }

    public async Task<IReadOnlyList<TreatmentPlan>> GetByPatientIdAsync(Guid clinicId, Guid patientId, CancellationToken cancellationToken)
    {
        var filter = Builders<TreatmentPlanDocument>.Filter.Where(d => d.ClinicId == clinicId && d.PatientId == patientId);

        var docs = _sessionAccessor.Current is { } session
            ? await _context.TreatmentPlans.Find(session, filter).ToListAsync(cancellationToken)
            : await _context.TreatmentPlans.Find(filter).ToListAsync(cancellationToken);

        return docs.Select(TreatmentPlanDocumentMapper.ToDomain).ToList();
    }

    public async Task AddAsync(TreatmentPlan plan, CancellationToken cancellationToken)
    {
        var doc = TreatmentPlanDocumentMapper.ToDocument(plan);

        if (_sessionAccessor.Current is { } session)
        {
            await _context.TreatmentPlans.InsertOneAsync(session, doc, cancellationToken: cancellationToken);
        }
        else
        {
            await _context.TreatmentPlans.InsertOneAsync(doc, cancellationToken: cancellationToken);
        }
    }

    public async Task<bool> DeleteWithStepsAsync(Guid clinicId, Guid patientId, Guid planId, CancellationToken cancellationToken)
    {
        var session = _sessionAccessor.Current ?? throw new InvalidOperationException("Plan deletion requires a transaction.");
        var deleted = await _context.TreatmentPlans.DeleteOneAsync(session,
            p => p.Id == planId && p.PatientId == patientId && p.ClinicId == clinicId,
            cancellationToken: cancellationToken);
        if (deleted.DeletedCount == 0) return false;

        await _context.TreatmentSteps.DeleteManyAsync(session,
            s => s.TreatmentPlanId == planId && s.ClinicId == clinicId,
            cancellationToken: cancellationToken);
        return true;
    }

    public async Task ReplaceAsync(TreatmentPlan plan, CancellationToken cancellationToken)
    {
        var doc = TreatmentPlanDocumentMapper.ToDocument(plan);
        var filter = Builders<TreatmentPlanDocument>.Filter.Eq(d => d.Id, plan.Id);

        if (_sessionAccessor.Current is { } session)
        {
            var result = await _context.TreatmentPlans.ReplaceOneAsync(session, filter, doc, cancellationToken: cancellationToken);
            // Abort a concurrent step creation if the parent was deleted before its transaction started.
            if (result.MatchedCount == 0)
                throw new InvalidOperationException("Kế hoạch điều trị không còn tồn tại.");
        }
        else
        {
            await _context.TreatmentPlans.ReplaceOneAsync(filter, doc, cancellationToken: cancellationToken);
        }
    }
}
