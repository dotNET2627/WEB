using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Patients;

namespace DentalManagement.Application.PatientPortal;

public sealed record OtpRequestOutcome(string? Challenge, int RetryAfterSeconds, string? MaskedPhone);
public sealed record OtpDelivery(string To, string Code, DateTimeOffset ExpiresAt, string RequestId);

public sealed class PatientOtp(
    PatientOtpOptions options, IPatientOtpRepository challenges, IPatientPortalAccessRepository access,
    IPatientRepository patients, IClinicRepository clinics, IAuditRepository audit, ITransactionRunner transactions, IClock clock)
{
    private const int CooldownSeconds = 60;
    private static readonly TimeSpan RequestWindow = TimeSpan.FromMinutes(15);

    public Task<Result<OtpRequestOutcome>> RequestLoginAsync(string? phone, CancellationToken ct) =>
        MobilePhone.Normalize(phone) is { } number
            ? RequestAsync(number, null, ct)
            : Task.FromResult(Result<OtpRequestOutcome>.Failure("otp.phone", "Nhập số điện thoại di động hợp lệ."));

    public async Task<Result<OtpRequestOutcome>> RequestLinkAsync(string? session, CancellationToken ct)
    {
        if (PatientPortalAccess.Normalize(session) is not { } token)
            return LinkUnavailable();
        var sessionHash = PatientPortalAccess.Hash(token);
        var identity = await access.FindOtpCandidateAsync(sessionHash, clock.UtcNow, ct);
        var phone = await CurrentPhoneAsync(identity, ct);
        return phone is not null ? await RequestAsync(phone, sessionHash, ct) : LinkUnavailable();
    }

    public async Task<Result<PortalSession?>> VerifyAsync(string? challenge, string? otp, string? session, bool linking, CancellationToken ct)
    {
        if (PatientPortalAccess.Normalize(challenge) is not { } proof || otp is not { Length: 6 } ||
            !otp.All(char.IsAsciiDigit) || linking && PatientPortalAccess.Normalize(session) is null)
            return InvalidProof();
        var sessionHash = linking ? PatientPortalAccess.Hash(PatientPortalAccess.Normalize(session)!) : null;
        var challengeHash = PatientPortalAccess.Hash(proof);
        var entry = await challenges.CountGuessAsync(challengeHash, sessionHash, clock.UtcNow, ct);
        if (entry is null || !CryptographicOperations.FixedTimeEquals(
                Encoding.ASCII.GetBytes(Code(entry.ChallengeHash)), Encoding.ASCII.GetBytes(otp)))
            return InvalidProof();

        try
        {
            return await transactions.ExecuteAsync(async token =>
            {
                var now = clock.UtcNow;
                if (!await challenges.ConsumeAsync(entry, now, token))
                    return InvalidProof();
                var identity = sessionHash is null ? await access.FindOtpOwnerAsync(entry.PhoneHash, token)
                    : await access.FindOtpCandidateAsync(sessionHash, now, token);
                var phone = await CurrentPhoneAsync(identity, token);
                if (identity is null || phone is null || PhoneHash(phone) != entry.PhoneHash)
                    return InvalidProof();

                if (sessionHash is not null)
                {
                    if (!await access.LinkOtpAsync(identity, sessionHash, entry.PhoneHash, now, token))
                        return InvalidProof();
                    await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, null, "portal.otp_link", "patient",
                        identity.PatientId, null, null, null, identity.ClinicId), token);
                    return Result<PortalSession?>.Success(null);
                }

                var result = new PortalSession(PatientPortalAccess.NewSecret(), now.AddDays(7));
                return await access.StartOtpSessionAsync(identity, entry.PhoneHash, PatientPortalAccess.Hash(result.Token), result.ExpiresAt, token)
                    ? Result<PortalSession?>.Success(result) : InvalidProof();
            }, ct);
        }
        catch (DuplicateIdentityException)
        {
            return Result<PortalSession?>.Failure("otp.link_conflict", "Không thể liên kết số điện thoại này. Vui lòng liên hệ phòng khám.");
        }
    }

    public async Task<OtpDelivery?> PrepareDeliveryAsync(PatientOtpChallenge challenge, CancellationToken ct)
    {
        var identity = challenge.LinkSessionHash is { } sessionHash
            ? await access.FindOtpCandidateAsync(sessionHash, clock.UtcNow, ct)
            : await access.FindOtpOwnerAsync(challenge.PhoneHash, ct);
        var phone = await CurrentPhoneAsync(identity, ct);
        return phone is not null && PhoneHash(phone) == challenge.PhoneHash && challenge.ExpiresAt > clock.UtcNow
            ? new(phone, Code(challenge.ChallengeHash), challenge.ExpiresAt, challenge.ChallengeHash) : null;
    }

    private async Task<Result<OtpRequestOutcome>> RequestAsync(string phone, string? sessionHash, CancellationToken ct)
    {
        var phoneHash = PhoneHash(phone);
        for (var attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                return await transactions.ExecuteAsync(async token =>
                {
                    var now = clock.UtcNow;
                    var existing = await challenges.FindForPhoneAsync(phoneHash, token);
                    var stillInWindow = existing is not null && existing.WindowStartsAt + RequestWindow > now;
                    var windowStartsAt = stillInWindow ? existing!.WindowStartsAt : now;
                    var count = stillInWindow ? existing!.RequestCount : 0;
                    var next = count >= 3 ? windowStartsAt + RequestWindow : existing?.RequestedAt.AddSeconds(CooldownSeconds);
                    if (next > now)
                        return Result<OtpRequestOutcome>.Success(new(null, (int)Math.Ceiling((next.Value - now).TotalSeconds), null));

                    var challenge = PatientPortalAccess.NewSecret();
                    var expiration = now.AddMinutes(5);
                    var until = windowStartsAt + RequestWindow;
                    await challenges.StoreAsync(new(phoneHash, PatientPortalAccess.Hash(challenge), sessionHash,
                        windowStartsAt, count + 1, now, expiration, until > expiration ? until : expiration, now),
                        existing is null, token);
                    return Result<OtpRequestOutcome>.Success(new(challenge, CooldownSeconds, MobilePhone.Mask(phone)));
                }, ct);
            }
            catch (DuplicateIdentityException) when (attempt == 0)
            {
                // The same phone was reserved by a concurrent request. Recheck cooldown.
            }
        }
        throw new InvalidOperationException("Could not reserve OTP request.");
    }

    private async Task<string?> CurrentPhoneAsync(PatientPortalIdentity? identity, CancellationToken ct)
    {
        if (identity is null || await access.IsLockedAsync(identity, ct) ||
            await clinics.GetByIdAsync(identity.ClinicId, ct) is not { IsActive: true })
            return null;
        var patient = await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct);
        return MobilePhone.Normalize(patient?.PhoneNumber);
    }

    private byte[] Digest(string value) => HMACSHA256.HashData(
        options.Key ?? throw new InvalidOperationException("OTP is not configured."), Encoding.ASCII.GetBytes(value));
    private string PhoneHash(string phone) => Convert.ToHexString(Digest("patient-otp-phone:" + phone));
    private string Code(string id) => (BinaryPrimitives.ReadUInt64BigEndian(Digest("patient-otp-code:" + id)) % 1_000_000)
        .ToString("D6", CultureInfo.InvariantCulture);

    private static Result<PortalSession?> InvalidProof() =>
        Result<PortalSession?>.Failure("otp.invalid", "Mã xác thực không hợp lệ hoặc đã hết hạn.");
    private static Result<OtpRequestOutcome> LinkUnavailable() =>
        Result<OtpRequestOutcome>.Failure("otp.link_unavailable", "Cần mã kích hoạt mới và số điện thoại hợp lệ trên hồ sơ.");
}
