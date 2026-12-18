using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Documents;
using DentalManagement.Application.Patients;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Doctors;
using DentalManagement.Domain.Inventory;
using DentalManagement.Domain.Prescriptions;

namespace DentalManagement.Application.Prescriptions;

public sealed record PrescriptionLineInput(
    Guid? InventoryItemId, string? Name, string? Unit, int Quantity, string? Dosage, string? Instructions,
    PrescriptionDirections? Directions = null);

public sealed record SavePrescriptionRequest(
    Guid? AppointmentId, string? Diagnosis, string? Notes, IReadOnlyList<PrescriptionLineInput>? Lines,
    Guid? TreatmentProgressId = null, PrescriptionHeader? Header = null, Guid? RequestId = null);

public sealed record PrescriptionView(
    Guid Id, string Code, Guid PatientId, Guid? AppointmentId, string? DoctorName, bool OwnsPrescription,
    string Status, string Diagnosis, string? Notes, IReadOnlyList<PrescriptionLine> Lines,
    DateTimeOffset CreatedAt, DateTimeOffset? IssuedAt, DateTimeOffset? DispensedAt,
    string? PatientName = null, string? PatientCode = null, Guid? TreatmentProgressId = null, bool CanEditDraft = false,
    PrescriptionHeader? Header = null, Guid? DoctorId = null, string? RequestedDoctorName = null, bool StockPosted = false);

public sealed record PrescriptionCatalogItem(Guid Id, string Code, string Name, string Unit, string? Route = null);

public sealed record SaveMedicineRequest(string? Name, string? Category, string? Unit,
    string? Route, string? Instructions, string? DescriptionHtml);

public sealed record MedicineView(Guid Id, string Name, string Category, string Unit, string Route,
    string? Instructions, string? DescriptionHtml, DateTimeOffset CreatedAt)
{
    public static MedicineView From(InventoryItem item) => new(item.Id, item.Name, item.Category, item.Unit,
        item.Medicine!.Route, item.Medicine.Instructions, item.Medicine.DescriptionHtml, item.CreatedAt);
}

public sealed record PrescriptionPage(
    IReadOnlyList<PrescriptionView> Items, int Page, int PageSize, long TotalCount, bool CanPrescribe);

public sealed class PrescriptionService(
    IPrescriptionRepository prescriptions, IPatientRepository patients, IDoctorRepository doctors,
    IUserRepository users, IAppointmentRepository appointments, IInventoryItemRepository inventory,
    StockDocumentsService stock, IClock clock, ITransactionRunner transactions, ITreatmentProgressRepository progress)
{
    public async Task<Result<PrescriptionPage>> ListAsync(
        ICurrentUser actor, Guid patientId, PagedQuery query, CancellationToken ct)
    {
        var clinicId = actor.ClinicId!.Value;
        if (await patients.GetByIdAsync(clinicId, patientId, ct) is null)
            return Result<PrescriptionPage>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

        var doctor = await GetDoctorAsync(actor, ct);
        var result = await prescriptions.ListAsync(clinicId, patientId, doctor?.Id, query, ct, draftCreatorId: actor.UserId);
        var views = await ToViewsAsync(result.Items, doctor?.Id, actor.UserId, clinicId, ct);
        return Result<PrescriptionPage>.Success(new(views, result.Page, result.PageSize, result.TotalCount, doctor is not null));
    }

    public async Task<Result<PrescriptionPage>> ListAllAsync(
        ICurrentUser actor, Guid? patientId, Guid? doctorId, string? status, PagedQuery query, CancellationToken ct)
    {
        var clinicId = actor.ClinicId!.Value;
        var doctor = await GetDoctorAsync(actor, ct);
        // Only allow filtering by doctor if the actor is that doctor (for "my prescriptions" view)
        var effectiveDoctorId = (doctorId is { } && doctor is { } && doctorId == doctor.Id) ? doctorId : null;
        var result = await prescriptions.ListAllAsync(clinicId, patientId, effectiveDoctorId, status, query, ct, actor.UserId, doctor is not null);
        var views = await ToViewsAsync(result.Items, doctor?.Id, actor.UserId, clinicId, ct);
        return Result<PrescriptionPage>.Success(new(views, result.Page, result.PageSize, result.TotalCount, doctor is not null));
    }

    public async Task<Result<PrescriptionView>> GetAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct)
    {
        var doctor = await GetDoctorAsync(actor, ct);
        var prescription = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, ct);
        if (prescription is null ||
            (prescription.Status == PrescriptionStatus.Draft && !prescription.CanEditDraft(actor.UserId, doctor?.Id)))
            return Result<PrescriptionView>.Failure("prescription.not_found", "Không tìm thấy đơn thuốc.");

        return Result<PrescriptionView>.Success((await ToViewsAsync([prescription], doctor?.Id, actor.UserId, actor.ClinicId!.Value, ct))[0]);
    }

    public async Task<IReadOnlyList<MedicineView>> ListMedicinesAsync(Guid clinicId, CancellationToken ct) =>
        (await inventory.ListByClinicAsync(clinicId, null, ct))
        .Where(item => item.IsActive && item.Medicine is not null)
        .OrderByDescending(item => item.CreatedAt)
        .Select(MedicineView.From).ToArray();

    public async Task<Result<MedicineView>> SaveMedicineAsync(Guid clinicId, Guid? id, SaveMedicineRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Category) ||
            string.IsNullOrWhiteSpace(request.Unit) || string.IsNullOrWhiteSpace(request.Route))
            return Result<MedicineView>.Failure("medicine.required", "Vui lòng nhập tên, danh mục, đơn vị và cách dùng.");
        if (request.Name.Length > 200 || request.Category.Length > 100 || request.Unit.Length > 50 ||
            request.Route.Length > 100 || request.Instructions?.Length > 2000 || request.DescriptionHtml?.Length > 30000)
            return Result<MedicineView>.Failure("medicine.length", "Thông tin thuốc vượt quá độ dài cho phép.");

        var now = clock.UtcNow;
        InventoryItem item;
        if (id.HasValue)
        {
            var existing = await inventory.GetByIdAsync(id.Value, ct);
            if (existing?.ClinicId != clinicId || !existing.IsActive || existing.Medicine is null)
                return Result<MedicineView>.Failure("medicine.not_found", "Không tìm thấy thuốc trong chi nhánh.");
            item = existing;
            var change = item.Update(request.Name, request.Category, request.Unit, item.MinimumStock, item.Description, true, now);
            if (change.IsFailure)
                return Result<MedicineView>.Failure(change.Error!.Code, change.Error.Message);
        }
        else
        {
            var code = $"TH-{Guid.NewGuid():N}"[..15];
            var created = InventoryItem.Create(clinicId, code, request.Name, request.Category, request.Unit, 0, null, now);
            if (created.IsFailure)
                return Result<MedicineView>.Failure(created.Error!.Code, created.Error.Message);
            item = created.Value!;
        }
        item.SetMedicineDetails(new(request.Route.Trim(), request.Instructions?.Trim(), request.DescriptionHtml?.Trim()));
        if (id.HasValue) await inventory.ReplaceAsync(item, ct);
        else await inventory.AddAsync(item, ct);
        return Result<MedicineView>.Success(MedicineView.From(item));
    }

    public async Task<IReadOnlyList<PrescriptionCatalogItem>> ListCatalogAsync(Guid clinicId, string? search, CancellationToken ct) =>
        (await inventory.ListByClinicAsync(clinicId, search, ct))
        .Where(item => item.IsActive)
        .Take(100)
        .Select(item => new PrescriptionCatalogItem(item.Id, item.Code, item.Name, item.Unit, item.Medicine?.Route))
        .ToArray();

    public async Task<Result<Guid>> CreateAsync(ICurrentUser actor, Guid patientId, SavePrescriptionRequest request, CancellationToken ct)
    {
        var clinicId = actor.ClinicId!.Value;
        var doctor = await GetDoctorAsync(actor, ct);
        if (actor.UserId is not { } creator)
            return Result<Guid>.Failure("prescription.forbidden", "Vui lòng đăng nhập để tạo đơn nháp.");
        if (await patients.GetByIdAsync(clinicId, patientId, ct) is null)
            return Result<Guid>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");
        if (request.AppointmentId is { } appointmentId)
        {
            var appointment = await appointments.GetByIdAsync(appointmentId, ct);
            if (appointment is null || appointment.ClinicId != clinicId ||
                appointment.PatientId != patientId || (doctor is not null && appointment.DoctorId != doctor.Id))
                return Result<Guid>.Failure("appointment.not_found", "Không tìm thấy ca khám của bác sĩ cho bệnh nhân này.");
        }

        var assigned = request.Header?.RequestedDoctorId;
        var author = assigned.HasValue && assigned != doctor?.Id ? null : doctor?.Id;
        var id = request.RequestId is { } key
            ? new Guid(System.Security.Cryptography.SHA256.HashData(
                System.Text.Encoding.UTF8.GetBytes($"{clinicId:N}/{patientId:N}/{creator:N}/{key:N}")).AsSpan(0, 16))
            : Guid.NewGuid();
        var result = await WithStockAsync(async token =>
        {
            if (request.RequestId.HasValue && await prescriptions.GetAsync(clinicId, patientId, id, token) is not null)
                return Result.Success();
            var prescription = new Prescription(id, clinicId, patientId, author, request.AppointmentId, creator);
            var saved = await SaveDraftAsync(prescription, request, token);
            if (saved.IsFailure) return saved;
            await prescriptions.AddAsync(prescription, token);
            return Result.Success();
        }, ct);
        return result.IsSuccess ? Result<Guid>.Success(id) : Result<Guid>.Failure(result.Error!.Code, result.Error.Message);
    }

    private static bool CanPost(ICurrentUser actor) =>
        actor.HasPermission(DefaultPermissions.Prescriptions.Dispense) || actor.HasPermission(DefaultPermissions.Inventory.Export);

    private async Task<Result> WithStockAsync(Func<CancellationToken, Task<Result>> work, CancellationToken ct)
    {
        try { return await transactions.ExecuteAsync(work, ct); }
        catch (DispenseFailure failure) { return Result.Failure(failure.Error.Code, failure.Error.Message); }
    }

    private async Task SyncStockAsync(Prescription prescription, Guid actor, CancellationToken ct)
    {
        var posted = await stock.SyncPrescriptionAsync(prescription, actor, ct);
        if (posted.IsFailure) throw new DispenseFailure(posted.Error!);
    }

    // Posting is explicit. Saving a prescription alone never consumes stock.
    public async Task<Result> PostStockAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct)
    {
        if (!CanPost(actor) || actor.UserId is not { } userId)
            return Result.Failure("prescription.forbidden", "Bạn không có quyền xuất kho.");
        var doctor = await GetDoctorAsync(actor, ct);
        return await WithStockAsync(async token =>
        {
            var rx = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, token);
            if (rx is null || !rx.CanEditDraft(userId, doctor?.Id)) return NotFound();
            if (rx.StockPosted) return Result.Success();
            if (!rx.Lines.Any(l => l.InventoryItemId.HasValue))
                return Result.Failure("prescription.external_medicine", "Đơn chỉ có thuốc ngoài kho.");
            await SyncStockAsync(rx, userId, token);
            await prescriptions.ReplaceAsync(rx, token);
            return Result.Success();
        }, ct);
    }

    public async Task<Result> UpdateAsync(ICurrentUser actor, Guid patientId, Guid id, SavePrescriptionRequest request, CancellationToken ct)
    {
        var doctor = await GetDoctorAsync(actor, ct);
        return await WithStockAsync(async token =>
        {
            var prescription = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, token);
            if (prescription is null)
                return NotFound();
            if (prescription.Status == PrescriptionStatus.Draft
                ? !prescription.CanEditDraft(actor.UserId, doctor?.Id)
                : prescription.DoctorId != doctor?.Id)
                return NotFound();
            if (prescription.Status != PrescriptionStatus.Draft)
                return Result.Failure("prescription.invalid_state", "Chỉ có thể sửa đơn nháp.");
            if (request.AppointmentId is { } appointmentId && appointmentId != prescription.AppointmentId)
                return Result.Failure("prescription.invalid", "Không thể đổi ca khám của đơn thuốc.");
            if (doctor is not null && prescription.DoctorId is null &&
                (request.Header?.RequestedDoctorId is null || request.Header.RequestedDoctorId == doctor.Id))
            {
                if (prescription.AppointmentId is { } visit &&
                    (await appointments.GetByIdAsync(visit, token))?.DoctorId != doctor.Id)
                    return Result.Failure("prescription.forbidden", "Ca khám này thuộc bác sĩ khác.");
                prescription.AcceptDraft(doctor.Id);
            }
            if (prescription.StockPosted && !CanPost(actor))
                return Result.Failure("prescription.forbidden", "Bạn không có quyền điều chỉnh phiếu xuất kho.");
            var saved = await SaveDraftAsync(prescription, request, token);
            if (saved.IsFailure) return saved;
            if (prescription.StockPosted)
                await SyncStockAsync(prescription, actor.UserId!.Value, token);
            await prescriptions.ReplaceAsync(prescription, token);
            return saved;
        }, ct);
    }

    public async Task<Result> DeleteDraftAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct)
    {
        var doctor = await GetDoctorAsync(actor, ct);
        return await WithStockAsync(async token =>
        {
            var rx = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, token);
            if (rx is null || actor.UserId is not { } userId || !rx.CanEditDraft(userId, doctor?.Id))
                return NotFound();
            if (rx.StockPosted)
            {
                if (!CanPost(actor))
                    return Result.Failure("prescription.forbidden", "Bạn không có quyền hoàn thuốc về kho.");
                var cancelled = rx.Cancel();
                if (cancelled.IsFailure) return cancelled;
                await SyncStockAsync(rx, userId, token);
            }
            await prescriptions.DeleteDraftAsync(rx.ClinicId, patientId, id, token);
            return Result.Success();
        }, ct);
    }

    public Task<Result> IssueAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct) =>
        ChangeOwnedAsync(actor, patientId, id, (prescription, _) => Task.FromResult(prescription.Issue(clock.UtcNow)), ct);

    public Task<Result> CancelAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct) =>
        ChangeOwnedAsync(actor, patientId, id, (prescription, _) => Task.FromResult(prescription.Cancel()), ct);

    public async Task<Result> DispenseAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct)
    {
        if (actor.UserId is not { } userId)
            return Result.Failure("prescription.forbidden", "Không xác định được nhân viên cấp phát.");

        return await WithStockAsync(async token =>
        {
            var prescription = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, token);
            if (prescription is null || prescription.Status == PrescriptionStatus.Draft)
                return NotFound();
            if (prescription.Status == PrescriptionStatus.Dispensed)
                return Result.Success();

            var state = prescription.Dispense(userId, clock.UtcNow);
            if (state.IsFailure) return state;
            if (!prescription.StockPosted)
                await SyncStockAsync(prescription, userId, token);
            await prescriptions.ReplaceAsync(prescription, token);
            return Result.Success();
        }, ct);
    }

    private async Task<Result> ChangeOwnedAsync(
        ICurrentUser actor, Guid patientId, Guid id, Func<Prescription, CancellationToken, Task<Result>> change, CancellationToken ct)
    {
        var doctor = await GetDoctorAsync(actor, ct);
        if (doctor is null)
            return Result.Failure("prescription.doctor_required", "Chỉ bác sĩ được phân công tại chi nhánh mới có thể sửa đơn.");

        return await WithStockAsync(async token =>
        {
            var prescription = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, token);
            if (prescription is null || doctor.Id != prescription.DoctorId)
                return NotFound();

            var result = await change(prescription, token);
            if (result.IsFailure) return result;
            if (prescription.Status == PrescriptionStatus.Cancelled && prescription.StockPosted)
                await SyncStockAsync(prescription, actor.UserId!.Value, token);
            await prescriptions.ReplaceAsync(prescription, token);
            return result;
        }, ct);
    }

    private async Task<Result> SaveDraftAsync(Prescription prescription, SavePrescriptionRequest request, CancellationToken ct)
    {
        if (prescription.Status != PrescriptionStatus.Draft)
            return Result.Failure("prescription.invalid_state", "Chỉ có thể sửa đơn nháp.");
        if (string.IsNullOrWhiteSpace(request.Diagnosis) || request.Diagnosis.Length > 1000 ||
            request.Notes?.Length > 2000 || request.Lines is not { Count: > 0 and <= 50 } ||
            request.Lines.Any(line => line is null || line.Quantity < 1 ||
                line.Instructions?.Length > 1000 ||
                (line.Directions is { } d
                    ? string.IsNullOrWhiteSpace(d.PerDose) || d.Route?.Length > 100 || d.PerDay?.Length > 100 ||
                      d.PerDose.Length > 500 || d.Duration?.Length > 100
                    : string.IsNullOrWhiteSpace(line.Dosage) || line.Dosage.Length > 500)) ||
            request.Lines.Where(line => line.InventoryItemId.HasValue)
                .GroupBy(line => line.InventoryItemId).Any(group => group.Sum(line => (long)line.Quantity) > int.MaxValue))
            return Result.Failure("prescription.invalid", "Kiểm tra chẩn đoán, số lượng và liều dùng. Mỗi đơn có tối đa 50 dòng.");

        if (request.TreatmentProgressId is { } entryId && entryId != prescription.TreatmentProgressId &&
            await progress.FindAsync(prescription.ClinicId, prescription.PatientId, entryId, ct) is null)
            return Result.Failure("progress.not_found", "Không tìm thấy lần điều trị của bệnh nhân tại chi nhánh này.");

        var header = request.Header ?? prescription.Header;
        if (header is not null && (header.Date == default || header.PrintDate == default))
            return Result.Failure("prescription.date", "Vui lòng chọn ngày lập và ngày in đơn.");
        if (header?.RequestedDoctorId is Guid requested)
        {
            if (prescription.DoctorId.HasValue && prescription.DoctorId != requested)
                return Result.Failure("prescription.doctor", "Đơn đã được bác sĩ tiếp nhận.");
            if (requested != prescription.DoctorId && (await doctors.GetByIdAsync(requested, ct))?.IsAssignedTo(prescription.ClinicId) != true)
                return Result.Failure("prescription.doctor", "Bác sĩ không thuộc chi nhánh hiện tại.");
            if (prescription.AppointmentId is Guid visit && (await appointments.GetByIdAsync(visit, ct))?.DoctorId != requested)
                return Result.Failure("prescription.doctor", "Vui lòng chọn bác sĩ của ca khám.");
        }

        var lines = new List<PrescriptionLine>();
        foreach (var line in request.Lines)
        {
            var dosage = line.Directions?.Format() ?? line.Dosage!.Trim();
            if (line.InventoryItemId is { } inventoryItemId)
            {
                var item = await inventory.GetByIdAsync(inventoryItemId, ct);
                if (item is null || !item.IsActive || item.ClinicId != prescription.ClinicId)
                    return Result.Failure("prescription.inventory_item_not_found", "Thuốc đã chọn không có trong kho chi nhánh.");
                lines.Add(new(item.Id, item.Name, item.Unit, line.Quantity, dosage, line.Instructions?.Trim(), line.Directions));
            }
            else
            {
                if (string.IsNullOrWhiteSpace(line.Name) || line.Name.Length > 200 ||
                    string.IsNullOrWhiteSpace(line.Unit) || line.Unit.Length > 50)
                    return Result.Failure("prescription.invalid", "Nhập tên và đơn vị tính của thuốc ngoài kho.");
                lines.Add(new(null, line.Name.Trim(), line.Unit.Trim(), line.Quantity, dosage, line.Instructions?.Trim(), line.Directions));
            }
        }

        return prescription.SaveDraft(request.Diagnosis, request.Notes, lines, request.TreatmentProgressId, header);
    }

    private async Task<Doctor?> GetDoctorAsync(ICurrentUser actor, CancellationToken ct)
    {
        if (!actor.HasPermission(DefaultPermissions.Prescriptions.Create) || actor.UserId is not { } userId)
            return null;
        var doctor = await doctors.GetByUserIdAsync(userId, ct);
        return doctor is not null && actor.ClinicId is { } clinicId && doctor.IsAssignedTo(clinicId) ? doctor : null;
    }

    private async Task<IReadOnlyList<PrescriptionView>> ToViewsAsync(
        IReadOnlyCollection<Prescription> items, Guid? doctorId, Guid? userId, Guid clinicId, CancellationToken ct)
    {
        var authors = await doctors.GetByIdsAsync(items.Select(item => item.DoctorId ?? item.Header?.RequestedDoctorId)
            .OfType<Guid>().Distinct().ToArray(), ct);
        var names = (await users.GetByIdsAsync(authors.Select(author => author.UserId).Distinct().ToArray(), ct))
            .ToDictionary(user => user.Id, user => user.FullName);
        var namesByDoctor = authors.ToDictionary(author => author.Id, author => names.GetValueOrDefault(author.UserId));
        var patientIds = items.Select(item => item.PatientId).Distinct().ToArray();
        var patientsById = (await patients.GetByIdsAsync(clinicId, patientIds, ct)).ToDictionary(patient => patient.Id);
        return items.Select(item => new PrescriptionView(
            item.Id, item.Code, item.PatientId, item.AppointmentId, item.DoctorId is Guid author ? namesByDoctor.GetValueOrDefault(author) : null,
            doctorId.HasValue && doctorId == item.DoctorId, item.Status.ToString(), item.Diagnosis, item.Notes, item.Lines,
            item.CreatedAt, item.IssuedAt, item.DispensedAt,
            patientsById.GetValueOrDefault(item.PatientId)?.FullName,
            patientsById.GetValueOrDefault(item.PatientId)?.PatientCode, item.TreatmentProgressId,
            item.CanEditDraft(userId, doctorId), item.Header, item.DoctorId,
            item.Header?.RequestedDoctorId is Guid requested ? namesByDoctor.GetValueOrDefault(requested) : null, item.StockPosted)).ToArray();
    }

    private static Result NotFound() => Result.Failure("prescription.not_found", "Không tìm thấy đơn thuốc.");

    private sealed class DispenseFailure(Error error) : Exception(error.Message)
    {
        public Error Error { get; } = error;
    }
}
