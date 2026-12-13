using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Inventory.Batches.ConsumeStockFefo;
using DentalManagement.Application.Security;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Doctors;
using DentalManagement.Domain.Inventory;
using DentalManagement.Domain.Prescriptions;

namespace DentalManagement.Application.Prescriptions;

public sealed record PrescriptionLineInput(
    Guid? InventoryItemId, string? Name, string? Unit, int Quantity, string? Dosage, string? Instructions);

public sealed record SavePrescriptionRequest(
    Guid? AppointmentId, string? Diagnosis, string? Notes, IReadOnlyList<PrescriptionLineInput>? Lines);

public sealed record PrescriptionView(
    Guid Id, string Code, Guid PatientId, Guid? AppointmentId, string? DoctorName, bool OwnsPrescription,
    string Status, string Diagnosis, string? Notes, IReadOnlyList<PrescriptionLine> Lines,
    DateTimeOffset CreatedAt, DateTimeOffset? IssuedAt, DateTimeOffset? DispensedAt,
    string? PatientName = null, string? PatientCode = null);

public sealed record PrescriptionCatalogItem(Guid Id, string Code, string Name, string Unit);

public sealed record PrescriptionPage(
    IReadOnlyList<PrescriptionView> Items, int Page, int PageSize, long TotalCount, bool CanPrescribe);

public sealed class PrescriptionService(
    IPrescriptionRepository prescriptions, IPatientRepository patients, IDoctorRepository doctors,
    IUserRepository users, IAppointmentRepository appointments, IInventoryItemRepository inventory,
    ConsumeStockFefoHandler stock, IClock clock, ITransactionRunner transactions)
{
    public async Task<Result<PrescriptionPage>> ListAsync(
        ICurrentUser actor, Guid patientId, PagedQuery query, CancellationToken ct)
    {
        var clinicId = actor.ClinicId!.Value;
        if (await patients.GetByIdAsync(clinicId, patientId, ct) is null)
            return Result<PrescriptionPage>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");

        var doctor = await GetDoctorAsync(actor, ct);
        var result = await prescriptions.ListAsync(clinicId, patientId, doctor?.Id, query, ct);
        var views = await ToViewsAsync(result.Items, doctor?.Id, clinicId, ct);
        return Result<PrescriptionPage>.Success(new(views, result.Page, result.PageSize, result.TotalCount, doctor is not null));
    }

    public async Task<Result<PrescriptionPage>> ListAllAsync(
        ICurrentUser actor, Guid? patientId, Guid? doctorId, string? status, PagedQuery query, CancellationToken ct)
    {
        var clinicId = actor.ClinicId!.Value;
        var doctor = await GetDoctorAsync(actor, ct);
        // Only allow filtering by doctor if the actor is that doctor (for "my prescriptions" view)
        var effectiveDoctorId = (doctorId is { } && doctor is { } && doctorId == doctor.Id) ? doctorId : null;
        var result = await prescriptions.ListAllAsync(clinicId, patientId, effectiveDoctorId, status, query, ct);
        var views = await ToViewsAsync(result.Items, doctor?.Id, clinicId, ct);
        return Result<PrescriptionPage>.Success(new(views, result.Page, result.PageSize, result.TotalCount, doctor is not null));
    }

    public async Task<Result<PrescriptionView>> GetAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct)
    {
        var doctor = await GetDoctorAsync(actor, ct);
        var prescription = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, ct);
        if (prescription is null ||
            (prescription.Status == PrescriptionStatus.Draft && prescription.DoctorId != doctor?.Id))
            return Result<PrescriptionView>.Failure("prescription.not_found", "Không tìm thấy đơn thuốc.");

        return Result<PrescriptionView>.Success((await ToViewsAsync([prescription], doctor?.Id, actor.ClinicId!.Value, ct))[0]);
    }

    public async Task<IReadOnlyList<PrescriptionCatalogItem>> ListCatalogAsync(Guid clinicId, string? search, CancellationToken ct) =>
        (await inventory.ListByClinicAsync(clinicId, search, ct))
        .Where(item => item.IsActive)
        .Take(100)
        .Select(item => new PrescriptionCatalogItem(item.Id, item.Code, item.Name, item.Unit))
        .ToArray();

    public async Task<Result<Guid>> CreateAsync(ICurrentUser actor, Guid patientId, SavePrescriptionRequest request, CancellationToken ct)
    {
        var clinicId = actor.ClinicId!.Value;
        var doctor = await GetDoctorAsync(actor, ct);
        if (doctor is null)
            return Result<Guid>.Failure("prescription.doctor_required", "Chỉ bác sĩ được phân công tại chi nhánh mới có thể kê đơn.");
        if (await patients.GetByIdAsync(clinicId, patientId, ct) is null)
            return Result<Guid>.Failure("patient.not_found", "Không tìm thấy bệnh nhân.");
        if (request.AppointmentId is { } appointmentId)
        {
            var appointment = await appointments.GetByIdAsync(appointmentId, ct);
            if (appointment is null || appointment.ClinicId != clinicId ||
                appointment.PatientId != patientId || appointment.DoctorId != doctor.Id)
                return Result<Guid>.Failure("appointment.not_found", "Không tìm thấy ca khám của bác sĩ cho bệnh nhân này.");
        }

        var prescription = new Prescription(Guid.NewGuid(), clinicId, patientId, doctor.Id, request.AppointmentId);
        var saved = await SaveDraftAsync(prescription, request, ct);
        if (saved.IsFailure) return Result<Guid>.Failure(saved.Error!.Code, saved.Error.Message);

        await prescriptions.AddAsync(prescription, ct);
        return Result<Guid>.Success(prescription.Id);
    }

    public Task<Result> UpdateAsync(ICurrentUser actor, Guid patientId, Guid id, SavePrescriptionRequest request, CancellationToken ct) =>
        ChangeOwnedAsync(actor, patientId, id, async (prescription, token) =>
        {
            if (request.AppointmentId is { } appointmentId && appointmentId != prescription.AppointmentId)
                return Result.Failure("prescription.invalid", "Không thể đổi ca khám của đơn thuốc.");
            return await SaveDraftAsync(prescription, request, token);
        }, ct);

    public Task<Result> IssueAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct) =>
        ChangeOwnedAsync(actor, patientId, id, (prescription, _) => Task.FromResult(prescription.Issue(clock.UtcNow)), ct);

    public Task<Result> CancelAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct) =>
        ChangeOwnedAsync(actor, patientId, id, (prescription, _) => Task.FromResult(prescription.Cancel()), ct);

    public async Task<Result> DispenseAsync(ICurrentUser actor, Guid patientId, Guid id, CancellationToken ct)
    {
        if (actor.UserId is not { } userId)
            return Result.Failure("prescription.forbidden", "Không xác định được nhân viên cấp phát.");

        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                var prescription = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, token);
                if (prescription is null || prescription.Status == PrescriptionStatus.Draft)
                    return NotFound();
                if (prescription.Status == PrescriptionStatus.Dispensed)
                    return Result.Success();

                var state = prescription.Dispense(userId, clock.UtcNow);
                if (state.IsFailure) return state;

                var quantities = prescription.Lines.GroupBy(line => line.InventoryItemId!.Value);
                foreach (var quantity in quantities)
                {
                    var item = await inventory.GetByIdAsync(quantity.Key, token);
                    if (item is null || item.ClinicId != prescription.ClinicId || !item.IsActive ||
                        quantity.Any(line => line.Unit != item.Unit))
                        throw new DispenseFailure(new("prescription.inventory_item_unavailable",
                            "Thuốc trong đơn đã ngừng sử dụng, đổi đơn vị tính hoặc không còn thuộc kho chi nhánh."));

                    var consumed = await stock.ConsumeInTransactionAsync(new(
                        prescription.ClinicId, quantity.Key, quantity.Sum(line => line.Quantity),
                        InventoryTransactionType.PrescriptionDispense, prescription.Code), token);
                    if (consumed.IsFailure)
                        throw new DispenseFailure(consumed.Error!);
                }

                await prescriptions.ReplaceAsync(prescription, token);
                return Result.Success();
            }, ct);
        }
        catch (DispenseFailure failure)
        {
            return Result.Failure(failure.Error.Code, failure.Error.Message);
        }
    }

    private async Task<Result> ChangeOwnedAsync(
        ICurrentUser actor, Guid patientId, Guid id, Func<Prescription, CancellationToken, Task<Result>> change, CancellationToken ct)
    {
        var doctor = await GetDoctorAsync(actor, ct);
        if (doctor is null)
            return Result.Failure("prescription.doctor_required", "Chỉ bác sĩ được phân công tại chi nhánh mới có thể sửa đơn.");

        return await transactions.ExecuteAsync(async token =>
        {
            var prescription = await prescriptions.GetAsync(actor.ClinicId!.Value, patientId, id, token);
            if (prescription is null || doctor.Id != prescription.DoctorId)
                return NotFound();

            var result = await change(prescription, token);
            if (result.IsSuccess)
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
                string.IsNullOrWhiteSpace(line.Dosage) || line.Dosage.Length > 500 || line.Instructions?.Length > 1000) ||
            request.Lines.Where(line => line.InventoryItemId.HasValue)
                .GroupBy(line => line.InventoryItemId).Any(group => group.Sum(line => (long)line.Quantity) > int.MaxValue))
            return Result.Failure("prescription.invalid", "Kiểm tra chẩn đoán, số lượng và liều dùng. Mỗi đơn có tối đa 50 dòng.");

        var lines = new List<PrescriptionLine>();
        foreach (var line in request.Lines)
        {
            if (line.InventoryItemId is { } inventoryItemId)
            {
                var item = await inventory.GetByIdAsync(inventoryItemId, ct);
                if (item is null || !item.IsActive || item.ClinicId != prescription.ClinicId)
                    return Result.Failure("prescription.inventory_item_not_found", "Thuốc đã chọn không có trong kho chi nhánh.");
                lines.Add(new(item.Id, item.Name, item.Unit, line.Quantity, line.Dosage!.Trim(), line.Instructions?.Trim()));
            }
            else
            {
                if (string.IsNullOrWhiteSpace(line.Name) || line.Name.Length > 200 ||
                    string.IsNullOrWhiteSpace(line.Unit) || line.Unit.Length > 50)
                    return Result.Failure("prescription.invalid", "Nhập tên và đơn vị tính của thuốc ngoài kho.");
                lines.Add(new(null, line.Name.Trim(), line.Unit.Trim(), line.Quantity, line.Dosage!.Trim(), line.Instructions?.Trim()));
            }
        }

        return prescription.SaveDraft(request.Diagnosis, request.Notes, lines);
    }

    private async Task<Doctor?> GetDoctorAsync(ICurrentUser actor, CancellationToken ct)
    {
        if (!actor.HasPermission(DefaultPermissions.Prescriptions.Create) || actor.UserId is not { } userId)
            return null;
        var doctor = await doctors.GetByUserIdAsync(userId, ct);
        return doctor is not null && actor.ClinicId is { } clinicId && doctor.IsAssignedTo(clinicId) ? doctor : null;
    }

    private async Task<IReadOnlyList<PrescriptionView>> ToViewsAsync(
        IReadOnlyCollection<Prescription> items, Guid? doctorId, Guid clinicId, CancellationToken ct)
    {
        var authors = await doctors.GetByIdsAsync(items.Select(item => item.DoctorId).Distinct().ToArray(), ct);
        var names = (await users.GetByIdsAsync(authors.Select(author => author.UserId).Distinct().ToArray(), ct))
            .ToDictionary(user => user.Id, user => user.FullName);
        var namesByDoctor = authors.ToDictionary(author => author.Id, author => names.GetValueOrDefault(author.UserId));
        var patientIds = items.Select(item => item.PatientId).Distinct().ToArray();
        var patientsById = (await patients.GetByIdsAsync(clinicId, patientIds, ct)).ToDictionary(patient => patient.Id);
        return items.Select(item => new PrescriptionView(
            item.Id, item.Code, item.PatientId, item.AppointmentId, namesByDoctor.GetValueOrDefault(item.DoctorId),
            doctorId == item.DoctorId, item.Status.ToString(), item.Diagnosis, item.Notes, item.Lines,
            item.CreatedAt, item.IssuedAt, item.DispensedAt,
            patientsById.GetValueOrDefault(item.PatientId)?.FullName,
            patientsById.GetValueOrDefault(item.PatientId)?.PatientCode)).ToArray();
    }

    private static Result NotFound() => Result.Failure("prescription.not_found", "Không tìm thấy đơn thuốc.");

    private sealed class DispenseFailure(Error error) : Exception(error.Message)
    {
        public Error Error { get; } = error;
    }
}
