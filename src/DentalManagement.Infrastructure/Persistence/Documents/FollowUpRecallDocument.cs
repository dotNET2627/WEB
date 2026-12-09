using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class FollowUpRecallDocument : MongoDocument
{
    [BsonElement("clinicId")]
    public Guid ClinicId { get; init; }

    [BsonElement("patientId")]
    public Guid PatientId { get; init; }

    [BsonElement("doctorId")]
    public Guid? DoctorId { get; init; }

    [BsonElement("treatmentPlanId")]
    public Guid TreatmentPlanId { get; init; }

    [BsonElement("treatmentStepId")]
    public Guid TreatmentStepId { get; init; }

    [BsonElement("procedureName")]
    public string ProcedureName { get; init; } = string.Empty;

    [BsonElement("completedAt")]
    public DateTimeOffset CompletedAt { get; init; }

    [BsonElement("dueDate")]
    public DateTimeOffset DueDate { get; init; }

    [BsonElement("intervalDays")]
    public int IntervalDays { get; init; }

    [BsonElement("status")]
    public string Status { get; init; } = string.Empty;

    [BsonElement("callNotes")]
    public string? CallNotes { get; init; }

    [BsonElement("lastCalledAt")]
    public DateTimeOffset? LastCalledAt { get; init; }

    [BsonElement("bookedAppointmentId")]
    public Guid? BookedAppointmentId { get; init; }
}
