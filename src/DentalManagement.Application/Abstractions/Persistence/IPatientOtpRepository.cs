namespace DentalManagement.Application.Abstractions.Persistence;

public sealed record PatientOtpChallenge(
    string PhoneHash,
    string ChallengeHash,
    string? LinkSessionHash,
    DateTimeOffset WindowStartsAt,
    int RequestCount,
    DateTimeOffset RequestedAt,
    DateTimeOffset ExpiresAt,
    DateTimeOffset RetainUntil,
    DateTimeOffset? DeliverAt,
    int DeliveryAttempts = 0,
    int Guesses = 0,
    bool Consumed = false);

public interface IPatientOtpRepository
{
    Task<PatientOtpChallenge?> FindForPhoneAsync(string phoneHash, CancellationToken ct);
    Task StoreAsync(PatientOtpChallenge challenge, bool isNew, CancellationToken ct);
    Task<PatientOtpChallenge?> CountGuessAsync(string challengeHash, string? linkSessionHash, DateTimeOffset now, CancellationToken ct);
    Task<bool> ConsumeAsync(PatientOtpChallenge challenge, DateTimeOffset now, CancellationToken ct);
    Task<PatientOtpChallenge?> LeaseDeliveryAsync(DateTimeOffset now, CancellationToken ct);
    Task CompleteDeliveryAsync(PatientOtpChallenge challenge, CancellationToken ct);
}
