using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Prescriptions;

public sealed record PrescriptionHeader(Guid? RequestedDoctorId, DateOnly Date, DateOnly PrintDate);

public sealed record PrescriptionDirections(string? Route, string? PerDay, string? PerDose, string? Duration)
{
    public string Format() => string.Join(" · ", new[]
    {
        Route?.Trim(),
        string.IsNullOrWhiteSpace(PerDay) ? null : $"Mỗi ngày {PerDay.Trim()}",
        string.IsNullOrWhiteSpace(PerDose) ? null : $"Mỗi lần {PerDose.Trim()}",
        string.IsNullOrWhiteSpace(Duration) ? null : $"Dùng trong {Duration.Trim()}"
    }.Where(value => !string.IsNullOrWhiteSpace(value)));
}

public sealed record PrescriptionLine(
    Guid? InventoryItemId, string Name, string Unit, int Quantity, string Dosage, string? Instructions,
    PrescriptionDirections? Directions = null);

public sealed class Prescription(Guid id, Guid clinicId, Guid patientId, Guid? doctorId, Guid? appointmentId, Guid? createdBy = null)
    : AuditableEntity(id)
{
    public Guid ClinicId { get; } = clinicId;
    public Guid PatientId { get; } = patientId;
    public Guid? DoctorId { get; private set; } = doctorId;
    public Guid? CreatedBy { get; } = createdBy;
    public Guid? AppointmentId { get; } = appointmentId;
    public Guid? TreatmentProgressId { get; private set; }
    public PrescriptionHeader? Header { get; private set; }
    public string Code => $"RX-{Id:N}".ToUpperInvariant();
    public PrescriptionStatus Status { get; private set; }
    public string Diagnosis { get; private set; } = string.Empty;
    public string? Notes { get; private set; }
    public IReadOnlyList<PrescriptionLine> Lines { get; private set; } = [];
    public DateTimeOffset? IssuedAt { get; private set; }
    public DateTimeOffset? DispensedAt { get; private set; }
    public Guid? DispensedBy { get; private set; }
    public bool StockPosted { get; private set; }
    public Guid? SharedIssueId { get; private set; }
    public void SetStockPosted(bool posted, Guid? sharedIssueId = null)
    {
        StockPosted = posted;
        SharedIssueId = posted ? sharedIssueId : null;
    }

    public Result SaveDraft(string diagnosis, string? notes, IReadOnlyCollection<PrescriptionLine> lines,
        Guid? treatmentProgressId = null, PrescriptionHeader? header = null)
    {
        if (Status != PrescriptionStatus.Draft)
            return InvalidState("Chỉ có thể sửa đơn nháp.");
        if (string.IsNullOrWhiteSpace(diagnosis) || lines.Count == 0 ||
            lines.Any(line => string.IsNullOrWhiteSpace(line.Name) || string.IsNullOrWhiteSpace(line.Unit) ||
                string.IsNullOrWhiteSpace(line.Dosage) || line.Quantity < 1))
            return Result.Failure("prescription.invalid", "Nhập chẩn đoán, tên thuốc, số lượng, đơn vị và liều dùng.");

        Diagnosis = diagnosis.Trim();
        TreatmentProgressId = treatmentProgressId;
        Header = header;
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        Lines = lines.ToArray();
        Touch();
        return Result.Success();
    }

    public bool CanEditDraft(Guid? userId, Guid? actingDoctorId) =>
        Status == PrescriptionStatus.Draft && userId.HasValue &&
        (DoctorId.HasValue ? DoctorId == actingDoctorId : CreatedBy == userId || actingDoctorId.HasValue);

    public void AcceptDraft(Guid actingDoctorId)
    {
        if (Status == PrescriptionStatus.Draft && DoctorId is null)
            DoctorId = actingDoctorId;
    }

    public Result Issue(DateTimeOffset now)
    {
        if (!DoctorId.HasValue)
            return InvalidState("Bác sĩ cần kiểm tra và lưu đơn nháp trước khi phát hành.");
        if (Status == PrescriptionStatus.Issued)
            return Result.Success();
        if (Status != PrescriptionStatus.Draft || Lines.Count == 0)
            return InvalidState("Chỉ có thể phát hành đơn nháp có thuốc.");

        Status = PrescriptionStatus.Issued;
        IssuedAt = now;
        Touch();
        return Result.Success();
    }

    public Result Cancel()
    {
        if (Status == PrescriptionStatus.Dispensed)
            return InvalidState("Đơn đã cấp thuốc không thể hủy.");
        if (Status == PrescriptionStatus.Cancelled)
            return Result.Success();

        Status = PrescriptionStatus.Cancelled;
        Touch();
        return Result.Success();
    }

    public Result Dispense(Guid userId, DateTimeOffset now)
    {
        if (Status == PrescriptionStatus.Dispensed)
            return Result.Success();
        if (Status != PrescriptionStatus.Issued)
            return InvalidState("Chỉ có thể cấp thuốc cho đơn đã phát hành.");
        if (Lines.Any(line => line.InventoryItemId is null))
            return Result.Failure("prescription.external_medicine", "Đơn có thuốc ngoài kho phòng khám nên không thể cấp phát tại quầy.");

        Status = PrescriptionStatus.Dispensed;
        DispensedAt = now;
        DispensedBy = userId;
        Touch();
        return Result.Success();
    }

    public static Prescription Restore(
        Guid id, Guid clinicId, Guid patientId, Guid? doctorId, Guid? appointmentId, PrescriptionStatus status,
        string diagnosis, string? notes, IReadOnlyList<PrescriptionLine> lines, DateTimeOffset createdAt,
        DateTimeOffset updatedAt, DateTimeOffset? issuedAt, DateTimeOffset? dispensedAt, Guid? dispensedBy,
        Guid? treatmentProgressId = null, Guid? createdBy = null, PrescriptionHeader? header = null, bool stockPosted = false,
        Guid? sharedIssueId = null)
    {
        var prescription = new Prescription(id, clinicId, patientId, doctorId, appointmentId, createdBy)
        {
            Status = status,
            TreatmentProgressId = treatmentProgressId,
            Header = header,
            Diagnosis = diagnosis,
            Notes = notes,
            Lines = lines,
            IssuedAt = issuedAt,
            DispensedAt = dispensedAt,
            DispensedBy = dispensedBy,
            StockPosted = stockPosted,
            SharedIssueId = sharedIssueId
        };
        prescription.SetAuditDates(createdAt, updatedAt);
        return prescription;
    }

    private static Result InvalidState(string message) => Result.Failure("prescription.invalid_state", message);
}
