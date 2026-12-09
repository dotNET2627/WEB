using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Recalls;

/// <summary>
/// Đại diện cho một lịch nhắc tái khám định kỳ được sinh tự động sau khi hoàn thành thủ thuật.
/// </summary>
public sealed class FollowUpRecall : AuditableEntity
{
    public FollowUpRecall(
        Guid id,
        Guid clinicId,
        Guid patientId,
        Guid? doctorId,
        Guid treatmentPlanId,
        Guid treatmentStepId,
        string procedureName,
        DateTimeOffset completedAt,
        DateTimeOffset dueDate,
        int intervalDays)
        : base(id)
    {
        if (clinicId == Guid.Empty)
        {
            throw new ArgumentException("ClinicId không được để trống.", nameof(clinicId));
        }

        if (patientId == Guid.Empty)
        {
            throw new ArgumentException("PatientId không được để trống.", nameof(patientId));
        }

        if (treatmentPlanId == Guid.Empty)
        {
            throw new ArgumentException("TreatmentPlanId không được để trống.", nameof(treatmentPlanId));
        }

        if (treatmentStepId == Guid.Empty)
        {
            throw new ArgumentException("TreatmentStepId không được để trống.", nameof(treatmentStepId));
        }

        if (string.IsNullOrWhiteSpace(procedureName))
        {
            throw new ArgumentException("Tên thủ thuật không được để trống.", nameof(procedureName));
        }

        if (intervalDays <= 0)
        {
            throw new ArgumentException("Chu kỳ tái khám phải lớn hơn 0 ngày.", nameof(intervalDays));
        }

        ClinicId = clinicId;
        PatientId = patientId;
        DoctorId = doctorId;
        TreatmentPlanId = treatmentPlanId;
        TreatmentStepId = treatmentStepId;
        ProcedureName = procedureName.Trim();
        CompletedAt = completedAt;
        DueDate = dueDate;
        IntervalDays = intervalDays;
        Status = FollowUpRecallStatus.Pending;
    }

    public Guid ClinicId { get; private set; }
    public Guid PatientId { get; private set; }
    public Guid? DoctorId { get; private set; }
    public Guid TreatmentPlanId { get; private set; }
    public Guid TreatmentStepId { get; private set; }
    public string ProcedureName { get; private set; }
    public DateTimeOffset CompletedAt { get; private set; }
    public DateTimeOffset DueDate { get; private set; }
    public int IntervalDays { get; private set; }
    public FollowUpRecallStatus Status { get; private set; }
    public string? CallNotes { get; private set; }
    public DateTimeOffset? LastCalledAt { get; private set; }
    public Guid? BookedAppointmentId { get; private set; }

    public void UpdateStatus(
        FollowUpRecallStatus status,
        string? callNotes,
        DateTimeOffset? calledAt = null,
        Guid? bookedAppointmentId = null)
    {
        Status = status;
        if (callNotes is not null)
        {
            CallNotes = callNotes.Trim();
        }

        if (status == FollowUpRecallStatus.Called || calledAt.HasValue)
        {
            LastCalledAt = calledAt ?? DateTimeOffset.UtcNow;
        }

        if (bookedAppointmentId.HasValue)
        {
            BookedAppointmentId = bookedAppointmentId;
        }

        Touch();
    }

    public static FollowUpRecall Rehydrate(
        Guid id,
        Guid clinicId,
        Guid patientId,
        Guid? doctorId,
        Guid treatmentPlanId,
        Guid treatmentStepId,
        string procedureName,
        DateTimeOffset completedAt,
        DateTimeOffset dueDate,
        int intervalDays,
        FollowUpRecallStatus status,
        string? callNotes,
        DateTimeOffset? lastCalledAt,
        Guid? bookedAppointmentId,
        DateTimeOffset createdAt,
        DateTimeOffset updatedAt)
    {
        var recall = new FollowUpRecall(
            id,
            clinicId,
            patientId,
            doctorId,
            treatmentPlanId,
            treatmentStepId,
            procedureName,
            completedAt,
            dueDate,
            intervalDays)
        {
            Status = status,
            CallNotes = callNotes,
            LastCalledAt = lastCalledAt,
            BookedAppointmentId = bookedAppointmentId
        };

        recall.SetAuditDates(createdAt, updatedAt);
        return recall;
    }
}
