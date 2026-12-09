using System.Text.Json.Serialization;

namespace DentalManagement.Domain.Patients;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum PatientSource
{
    Staff = 0,
    Portal = 1
}

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum PatientVerificationStatus
{
    Pending = 0,
    Verified = 1
}
