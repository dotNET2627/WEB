using DentalManagement.Application.Reports;
using DentalManagement.Domain.Billing;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Persistence;
using DentalManagement.Infrastructure.Persistence.Mappings;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Services.Analytics;

public sealed class MongoClinicDashboard(MongoDatabaseContext db) : IClinicDashboard
{
    public async Task<ClinicDashboardResult> GetAsync(Guid clinicId, DashboardPeriod period, CancellationToken ct)
    {
        var start = period.Start;
        var end = period.EndExclusive;
        // Patient identities are shared across branches. Count each local registration only once.
        var registrations = db.Patients.Find(p => !p.IsDeleted &&
                p.Clinics.Any(c => c.ClinicId == clinicId && c.AddedAt >= start && c.AddedAt < end))
            .Project(p => new { p.Clinics }).ToListAsync(ct);
        var steps = db.TreatmentSteps.Find(s => s.ClinicId == clinicId &&
                s.Status == nameof(TreatmentStepStatus.Completed) && s.CompletedAt >= start && s.CompletedAt < end)
            .Project(s => new { s.CompletedAt, s.ServiceId, s.StepName }).ToListAsync(ct);
        var invoices = db.Invoices.Find(i => i.ClinicId == clinicId && i.IssuedAt >= start && i.IssuedAt < end &&
                (i.Status == nameof(InvoiceStatus.Unpaid) || i.Status == nameof(InvoiceStatus.PartiallyPaid)))
            .ToListAsync(ct);
        await Task.WhenAll(registrations, steps, invoices);

        var treatments = await steps;
        var serviceIds = treatments.Select(s => s.ServiceId).OfType<Guid>().Distinct().ToArray();
        var bills = await invoices;
        var patientIds = bills.Select(i => i.PatientId).Distinct().ToArray();
        var services = serviceIds.Length == 0 ? new Dictionary<Guid, string>() :
            (await db.Services.Find(s => serviceIds.Contains(s.Id)).Project(s => new { s.Id, s.Name })
                .ToListAsync(ct)).ToDictionary(s => s.Id, s => s.Name);
        var names = patientIds.Length == 0 ? new Dictionary<Guid, string>() :
            (await db.Patients.Find(p => !p.IsDeleted && patientIds.Contains(p.Id) && p.Clinics.Any(c => c.ClinicId == clinicId))
                .Project(p => new { p.Id, p.FullName }).ToListAsync(ct)).ToDictionary(p => p.Id, p => p.FullName);

        var added = (await registrations).Select(p => p.Clinics.First(c => c.ClinicId == clinicId).AddedAt);
        return new ClinicDashboardResult(
            period.CountActivity(added, treatments.Select(s => s.CompletedAt!.Value)),
            ClinicDashboardResult.CountProcedures(treatments.Select(s =>
                s.ServiceId is { } id && services.TryGetValue(id, out var name) ? name : s.StepName)),
            ClinicDashboardResult.GroupDebts(bills.Select(InvoiceDocumentMapper.ToDomain), names));
    }
}
