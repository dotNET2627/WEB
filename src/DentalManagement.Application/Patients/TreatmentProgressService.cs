using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Patients;

public sealed record TreatmentProgressInput(DateOnly Date, Guid? DoctorId, string? Album,
    string? CurrentTreatment, string? NextTreatment);

public sealed record TreatmentProgressEntry(Guid Id, Guid ClinicId, Guid PatientId, DateOnly Date,
    Guid? DoctorId, string? DoctorName, string? Album, string CurrentTreatment, string NextTreatment,
    DateTimeOffset CreatedAt, Guid Version);

public sealed record TreatmentWorkQuery(int Page = 1, int PageSize = 20, string Scope = "patient",
    string? Search = null, DateOnly? From = null, DateOnly? To = null, bool Ascending = false);

public sealed record TreatmentWorkImage(Guid Id, string Title, string ContentType, string Url);

public sealed record TreatmentWorkRow(Guid Id, Guid PatientId, string PatientName, string? PatientCode,
    string? DoctorName, string CurrentTreatment, string NextTreatment, DateOnly Date, IReadOnlyList<TreatmentWorkImage> Images);

public interface ITreatmentProgressRepository
{
    Task<PagedResult<TreatmentWorkRow>> WorkAsync(Guid clinic, TreatmentWorkQuery query, CancellationToken ct);
    Task<List<TreatmentProgressEntry>> ListAsync(Guid clinic, Guid patient, CancellationToken ct);
    Task<TreatmentProgressEntry?> FindAsync(Guid clinic, Guid patient, Guid id, CancellationToken ct);
    Task AddAsync(TreatmentProgressEntry entry, CancellationToken ct);
    Task<bool> ReplaceAsync(TreatmentProgressEntry entry, Guid version, CancellationToken ct);
    Task<bool> DeleteAsync(Guid clinic, Guid patient, Guid id, Guid version, CancellationToken ct);
}

public sealed class TreatmentProgressService(ITreatmentProgressRepository entries, IPatientRepository patients,
    IPatientDoctorDirectory doctors, ITransactionRunner transactions, IAuditRepository audit, IClock clock)
{
    private const string Conflict = "Lần điều trị đã thay đổi. Hãy tải lại danh sách và thử lại.";

    public Task<PagedResult<TreatmentWorkRow>> WorkAsync(Guid clinic, TreatmentWorkQuery query, CancellationToken ct) =>
        entries.WorkAsync(clinic, query, ct);

    public async Task<List<TreatmentProgressEntry>?> ListAsync(Guid clinic, Guid patient, CancellationToken ct)
    {
        if (await patients.GetByIdAsync(clinic, patient, ct) == null) return null;
        return await entries.ListAsync(clinic, patient, ct);
    }

    public Task<Result<TreatmentProgressEntry>> SaveAsync(Guid clinic, Guid patient, Guid actor,
        Guid? id, Guid? version, TreatmentProgressInput input, CancellationToken ct) =>
        transactions.ExecuteAsync(async token =>
        {
            if (input.Date == default || input.Album is not (null or "xray" or "intraoral" or "extraoral") ||
                input.CurrentTreatment?.Length > 5000 || input.NextTreatment?.Length > 5000)
                return Result<TreatmentProgressEntry>.Failure("progress.invalid", "Kiểm tra ngày, album và nội dung điều trị.");
            if (await patients.GetByIdAsync(clinic, patient, token) == null)
                return Result<TreatmentProgressEntry>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");
            var old = id.HasValue ? await entries.FindAsync(clinic, patient, id.Value, token) : null;
            if (id.HasValue && (old == null || old.Version != version))
                return Result<TreatmentProgressEntry>.Failure("progress.stale", Conflict);

            string? name = null;
            if (input.DoctorId is Guid doctor)
            {
                if (doctor == old?.DoctorId) name = old.DoctorName;
                else if (!(await doctors.GetNamesAsync(clinic, [doctor], token)).TryGetValue(doctor, out name))
                    return Result<TreatmentProgressEntry>.Failure("progress.doctor", "Bác sĩ không thuộc chi nhánh đang chọn.");
            }
            var entry = new TreatmentProgressEntry(id ?? Guid.NewGuid(), clinic, patient, input.Date,
                input.DoctorId, name, input.Album, input.CurrentTreatment?.Trim() ?? "", input.NextTreatment?.Trim() ?? "",
                old?.CreatedAt ?? clock.UtcNow, Guid.NewGuid());
            if (old == null) await entries.AddAsync(entry, token);
            else if (!await entries.ReplaceAsync(entry, old.Version, token))
                return Result<TreatmentProgressEntry>.Failure("progress.stale", Conflict);
            await LogAsync(clinic, actor, entry.Id, old == null ? "create" : "update", token);
            return Result<TreatmentProgressEntry>.Success(entry);
        }, ct);

    public Task<Result> DeleteAsync(Guid clinic, Guid patient, Guid actor, Guid id, Guid version, CancellationToken ct) =>
        transactions.ExecuteAsync(async token =>
        {
            if (await patients.GetByIdAsync(clinic, patient, token) == null)
                return Result.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");
            if (!await entries.DeleteAsync(clinic, patient, id, version, token))
                return Result.Failure("progress.stale", Conflict);
            await LogAsync(clinic, actor, id, "delete", token);
            return Result.Success();
        }, ct);

    private Task LogAsync(Guid clinic, Guid actor, Guid id, string operation, CancellationToken ct) =>
        audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, actor, null, "treatment_progress." + operation,
            "treatment_progress", id, null, null, null, clinic), ct);
}
