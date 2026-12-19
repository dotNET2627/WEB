using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;

namespace DentalManagement.Application.PatientPortal;

public enum PortalAccessStatus
{
    Authenticated,
    ProfileRequired,
    RecordRequired,
    ProfileNotFound,
    Unauthorized
}

public sealed record PortalProfileSummary(Guid PatientId, Guid ClinicId, string FullName, string? PatientCode,
    string ClinicName, PortalProfileRelationship Relationship, DateTimeOffset? VerifiedAt, DateTimeOffset? LastUsedAt);

public sealed record PortalAccessResult(PortalAccessStatus Status, PatientPortalIdentity? Identity = null,
    IReadOnlyList<PortalProfileSummary>? Profiles = null)
{
    public static PortalAccessResult Authenticated(PatientPortalIdentity identity,
        IReadOnlyList<PortalProfileSummary> profiles) => new(PortalAccessStatus.Authenticated, identity, profiles);

    public static PortalAccessResult ProfileRequired(IReadOnlyList<PortalProfileSummary> profiles) =>
        new(PortalAccessStatus.ProfileRequired, Profiles: profiles);

    public static PortalAccessResult RecordRequired() => new(PortalAccessStatus.RecordRequired);
    public static PortalAccessResult ProfileNotFound() => new(PortalAccessStatus.ProfileNotFound);
    public static PortalAccessResult Unauthorized() => new(PortalAccessStatus.Unauthorized);
}

/// <summary>
/// Xác định hồ sơ bệnh nhân đang dùng từ token tài khoản và hồ sơ được chọn (X-Patient-Id).
/// Fallback về liên kết cũ trong patientPortalAccess khi chưa có bản ghi patientAccountLinks.
/// </summary>
public sealed class PortalProfileResolver(
    IPatientAccountLinkRepository links, IPatientPortalAccessRepository access,
    IPatientAccountRepository accounts, IPatientRepository patients, IClinicRepository clinics, IClock clock)
{
    public async Task<PortalAccessResult> ResolveAsync(string? token, Guid? patientId, CancellationToken ct)
    {
        if (PatientPortalAccess.Normalize(token) is not { } secret) return PortalAccessResult.Unauthorized();
        var hash = PatientPortalAccess.Hash(secret);
        var now = clock.UtcNow;
        var account = await accounts.FindSessionAsync(hash, now, ct);
        if (account is not null)
            return Supports(account)
                ? await ResolveAccountAsync(account, patientId, ct)
                : PortalAccessResult.Unauthorized();

        // Phiên legacy (mã kích hoạt/OTP) chưa gắn với tài khoản email/Google.
        var legacy = await access.FindSessionAsync(hash, now, ct);
        if (legacy is null) return PortalAccessResult.Unauthorized();
        var profile = await DescribeAsync(legacy, PortalProfileRelationship.Self, null, null, ct);
        return profile is null
            ? PortalAccessResult.Unauthorized()
            : PortalAccessResult.Authenticated(legacy, [profile]);
    }

    public async Task<PortalAccessResult> ResolveAccountAsync(PatientAccountIdentity account, Guid? patientId,
        CancellationToken ct)
    {
        var entries = await LoadAsync(account, ct);
        var profiles = entries.Select(entry => entry.Profile).ToArray();

        if (patientId is { } id)
        {
            var match = entries.FirstOrDefault(entry => entry.Link.PatientId == id);
            return match is null
                ? PortalAccessResult.ProfileNotFound()
                : PortalAccessResult.Authenticated(match.Identity, profiles);
        }

        if (entries.Count == 0)
        {
            var legacy = await access.FindLinkedAccountAsync(account, ct);
            if (legacy is null) return PortalAccessResult.RecordRequired();
            var profile = await DescribeAsync(legacy, PortalProfileRelationship.Self, null, null, ct);
            return profile is null
                ? PortalAccessResult.RecordRequired()
                : PortalAccessResult.Authenticated(legacy, [profile]);
        }

        return entries.Count == 1
            ? PortalAccessResult.Authenticated(entries[0].Identity, profiles)
            : PortalAccessResult.ProfileRequired(profiles);
    }

    public async Task<IReadOnlyList<PortalProfileSummary>> ListAsync(PatientAccountIdentity account, CancellationToken ct) =>
        (await LoadAsync(account, ct)).Select(entry => entry.Profile).ToArray();

    private async Task<List<Entry>> LoadAsync(PatientAccountIdentity account, CancellationToken ct)
    {
        var entries = new List<Entry>();
        foreach (var link in await links.GetByAccountAsync(account.SubjectHash, ct))
        {
            var profile = await DescribeAsync(new(link.PatientId, link.ClinicId), link.Relationship,
                link.VerifiedAt, link.LastUsedAt, ct);
            if (profile is not null) entries.Add(new(link, profile));
        }

        return entries
            .OrderBy(entry => entry.Link.Relationship == PortalProfileRelationship.Self ? 0 : 1)
            .ThenBy(entry => entry.Link.CreatedAt)
            .ToList();
    }

    private async Task<PortalProfileSummary?> DescribeAsync(PatientPortalIdentity identity,
        PortalProfileRelationship relationship, DateTimeOffset? verifiedAt, DateTimeOffset? lastUsedAt,
        CancellationToken ct)
    {
        if (await access.IsLockedAsync(identity, ct)) return null;
        var patient = await patients.GetByIdAsync(identity.ClinicId, identity.PatientId, ct);
        var clinic = await clinics.GetByIdAsync(identity.ClinicId, ct);
        return patient is not null && clinic is { IsActive: true }
            ? new(patient.Id, identity.ClinicId, patient.FullName, patient.PatientCode, clinic.Name, relationship,
                verifiedAt, lastUsedAt)
            : null;
    }

    private static bool Supports(PatientAccountIdentity account) =>
        account.Provider is PatientIdentityProvider.Google or PatientIdentityProvider.Email;

    private sealed record Entry(PatientAccountLink Link, PortalProfileSummary Profile)
    {
        public PatientPortalIdentity Identity => new(Link.PatientId, Link.ClinicId);
    }
}
