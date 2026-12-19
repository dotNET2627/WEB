using System.Security.Cryptography;
using System.Text;
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.PatientPortal;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Auditing;
using DentalManagement.Domain.Clinics;
using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Application.Tests;

public sealed class PatientOnboardingTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task CreatesPendingPortalPatientAndLinksAccount()
    {
        var world = new World();
        var session = await world.StartSessionAsync("new@example.test");

        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, " Nguyễn Văn A ", "0901234567", new DateOnly(1990, 1, 1), true),
            "127.0.0.1", Ct);

        Assert.True(result.IsSuccess);
        var patient = Assert.Single(world.Patients.Patients);
        Assert.Equal(PatientSource.Portal, patient.Source);
        Assert.Equal(PatientVerificationStatus.Pending, patient.VerificationStatus);
        Assert.Null(patient.PatientCode);
        Assert.Equal("Nguyễn Văn A", patient.FullName);
        Assert.Equal("0901234567", patient.PhoneNumber);
        Assert.Equal(new DateOnly(1990, 1, 1), patient.DateOfBirth);
        Assert.True(patient.HasClinic(world.ClinicId));
        Assert.NotNull(await world.Patients.GetByIdAsync(world.ClinicId, patient.Id, Ct));

        var link = Assert.Single(world.LinkList);
        Assert.Equal(patient.Id, link.PatientId);
        Assert.Equal(world.ClinicId, link.ClinicId);
        Assert.Equal(PortalProfileRelationship.Self, link.Relationship);
        Assert.Equal(PatientOnboarding.ConsentVersion, link.ConsentVersion);
        Assert.Equal(world.UtcNow, link.ConsentAt!.Value);

        var audit = Assert.Single(world.AuditEntries);
        Assert.Equal("portal.profile_created", audit.Operation);
        Assert.Equal(patient.Id, audit.EntityId);
        Assert.Equal(world.ClinicId, audit.ClinicId);
        Assert.Equal("127.0.0.1", audit.IpAddress);

        var resolved = await world.Portal.ResolveAsync(session.Token, null, Ct);
        Assert.Equal(PortalAccessStatus.Authenticated, resolved.Status);
        Assert.Equal(patient.Id, resolved.Identity!.PatientId);
    }

    [Theory]
    [InlineData("090 123 4567")]
    [InlineData("+84 90 123 4567")]
    [InlineData("090.123.4567")]
    public async Task AcceptsVietnamesePhoneFormats(string phone)
    {
        var world = new World();
        var session = await world.StartSessionAsync($"phone-{phone.GetHashCode()}@example.test");
        Assert.True((await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", phone, null, true), null, Ct)).IsSuccess);
        Assert.Single(world.Patients.Patients);
    }

    [Theory]
    [InlineData("123")]
    [InlineData("abc")]
    [InlineData("+1 555 0100")]
    public async Task RejectsInvalidPhoneWithoutWriting(string phone)
    {
        var world = new World();
        var session = await world.StartSessionAsync($"bad-{phone.GetHashCode()}@example.test");
        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", phone, null, true), null, Ct);
        Assert.Equal("portal.invalid_profile", result.Error!.Code);
        Assert.Empty(world.Patients.Patients);
        Assert.Empty(world.LinkList);
    }

    [Fact]
    public async Task RejectsFutureDateOfBirth()
    {
        var world = new World();
        var session = await world.StartSessionAsync("future@example.test");
        var tomorrow = DateOnly.FromDateTime(world.UtcNow.UtcDateTime).AddDays(1);
        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", tomorrow, true), null, Ct);
        Assert.Equal("portal.invalid_profile", result.Error!.Code);
        Assert.Empty(world.Patients.Patients);
    }

    [Fact]
    public async Task RejectsMissingConsent()
    {
        var world = new World();
        var session = await world.StartSessionAsync("consent@example.test");
        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, false), null, Ct);
        Assert.Equal("portal.invalid_profile", result.Error!.Code);
        Assert.Empty(world.Patients.Patients);
    }

    [Fact]
    public async Task RejectsInactiveClinic()
    {
        var world = new World();
        world.DisableClinic();
        var session = await world.StartSessionAsync("inactive@example.test");
        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);
        Assert.Equal("portal.clinic_unavailable", result.Error!.Code);
        Assert.Empty(world.Patients.Patients);
    }

    [Fact]
    public async Task RejectsOnboardingWhenLinkedProfileIsLocked()
    {
        var world = new World();
        var identity = world.AddPatient();
        var account = World.Account("locked-onboard@example.test");
        await world.CreateLinkAsync(account, identity.PatientId);
        var session = await world.StartSessionAsync("locked-onboard@example.test");
        Assert.True((await world.Portal.SetLockedAsync(identity, true, Guid.NewGuid(), null, Ct)).IsSuccess);
        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);
        Assert.Equal("portal.locked", result.Error?.Code);
        Assert.Single(world.Patients.Patients);
    }

    [Fact]
    public async Task RejectsSecondProfileForSameAccount()
    {
        var world = new World();
        var session = await world.StartSessionAsync("double@example.test");
        var command = new CreatePortalProfileCommand(world.ClinicId, "Bệnh nhân", "0901234567", null, true);
        Assert.True((await world.Onboarding.CreateAsync(session.Token, command, null, Ct)).IsSuccess);

        var second = await world.Onboarding.CreateAsync(session.Token, command, null, Ct);

        Assert.Equal("portal.profile_exists", second.Error!.Code);
        Assert.Single(world.Patients.Patients);
    }

    [Fact]
    public async Task RejectsWhileAnotherSubmitOwnsTheClaim()
    {
        var world = new World();
        var account = World.Account("claimed@example.test");
        world.ClaimOnboarding(account, world.UtcNow);
        var session = await world.StartSessionAsync("claimed@example.test");

        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);

        Assert.Equal("portal.profile_exists", result.Error!.Code);
        Assert.Empty(world.Patients.Patients);
    }

    [Fact]
    public async Task AllowsOnboardingAfterClaimLeaseExpires()
    {
        var world = new World();
        var account = World.Account("expired-claim@example.test");
        world.ClaimOnboarding(account, world.UtcNow.AddMinutes(-10));
        var session = await world.StartSessionAsync("expired-claim@example.test");

        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);

        Assert.True(result.IsSuccess);
        Assert.Single(world.Patients.Patients);
    }

    [Fact]
    public async Task AllowsNewProfileWhenExistingLinkIsStale()
    {
        var world = new World();
        var account = World.Account("stale@example.test");
        await world.CreateLinkAsync(account, Guid.NewGuid()); // hồ sơ cũ đã bị xoá khỏi kho
        var session = await world.StartSessionAsync("stale@example.test");

        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);

        Assert.True(result.IsSuccess);
        Assert.Single(world.Patients.Patients);
        Assert.Equal(2, world.LinkList.Count); // link rác cũ + link mới
    }

    [Fact]
    public async Task RejectsLegacyLinkedAccount()
    {
        var world = new World();
        world.Links[World.Account("legacy@example.test")] = world.AddPatient();
        var session = await world.StartSessionAsync("legacy@example.test");
        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);
        Assert.Equal("portal.profile_exists", result.Error!.Code);
        Assert.Single(world.Patients.Patients); // chỉ hồ sơ legacy có sẵn
        Assert.Empty(world.LinkList); // không tạo liên kết mới
    }

    [Fact]
    public async Task RejectsMissingSession()
    {
        var world = new World();
        var result = await world.Onboarding.CreateAsync(null,
            new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);
        Assert.Equal("portal.unauthorized", result.Error!.Code);
        Assert.Empty(world.Patients.Patients);
    }

    [Fact]
    public async Task DoesNotReusePatientWithSamePhoneAndDateOfBirth()
    {
        var world = new World();
        var existing = new Patient(Guid.NewGuid(), "Bệnh nhân cũ", PatientSource.Staff,
            PatientVerificationStatus.Verified, "BN-000001");
        existing.UpdateContact("Bệnh nhân cũ", "0901234567", new DateOnly(1990, 1, 1));
        existing.AddClinic(world.ClinicId, null, null, world.UtcNow);
        world.Patients.Patients.Add(existing);

        var session = await world.StartSessionAsync("returning@example.test");
        var result = await world.Onboarding.CreateAsync(session.Token,
            new(world.ClinicId, "Bệnh nhân mới", "0901234567", new DateOnly(1990, 1, 1), true), null, Ct);

        Assert.True(result.IsSuccess);
        Assert.Equal(2, world.Patients.Patients.Count);
        Assert.Contains(world.Patients.Patients, patient => patient.Id != existing.Id &&
            patient.Source == PatientSource.Portal && patient.VerificationStatus == PatientVerificationStatus.Pending);
    }

    private sealed class World : IPatientAccountRepository, IPatientPortalAccessRepository,
        IPatientAccountLinkRepository, IClinicRepository, IAuditRepository, IClock, ITransactionRunner
    {
        private readonly Dictionary<Guid, Clinic> _clinics = [];
        private readonly Dictionary<PatientAccountIdentity, (string Hash, DateTimeOffset Expiry)> _sessions = [];
        private readonly Dictionary<(string Hash, Guid PatientId), PatientAccountLink> _accountLinks = [];
        private readonly HashSet<PatientPortalIdentity> _locked = [];
        private readonly Dictionary<string, DateTimeOffset> _onboardingClaims = [];

        public FakePatientRepository Patients { get; } = new();
        public List<AuditEntry> AuditEntries { get; } = [];
        public Dictionary<PatientAccountIdentity, PatientPortalIdentity> Links { get; } = [];
        public Guid ClinicId { get; }
        public PatientPortalAccess Portal { get; }
        public PatientOnboarding Onboarding { get; }
        public DateTimeOffset UtcNow { get; } = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

        public World()
        {
            var clinic = new Clinic(Guid.NewGuid(), "Nha khoa Trung tâm", "Address test");
            _clinics[clinic.Id] = clinic;
            ClinicId = clinic.Id;
            var resolver = new PortalProfileResolver(this, this, this, Patients, this, this);
            Portal = new(this, this, resolver, Patients, this, this, this, this, this);
            Onboarding = new(Portal, resolver, this, Patients, this, this, this, this, this);
        }

        public List<PatientAccountLink> LinkList => _accountLinks.Values.ToList();

        public PatientPortalIdentity AddPatient()
        {
            var identity = new PatientPortalIdentity(Guid.NewGuid(), ClinicId);
            var patient = new Patient(identity.PatientId, "Hồ sơ cũ", PatientSource.Staff,
                PatientVerificationStatus.Pending);
            patient.AddClinic(identity.ClinicId, null, null, UtcNow);
            Patients.Patients.Add(patient);
            return identity;
        }

        public void DisableClinic() => _clinics[ClinicId].Deactivate();

        public void ClaimOnboarding(PatientAccountIdentity account, DateTimeOffset at) =>
            _onboardingClaims[account.SubjectHash] = at;

        public async Task<PortalSession> StartSessionAsync(string email) =>
            Assert.IsType<PortalSession>(await Portal.StartAccountSessionAsync(PatientIdentityProvider.Email,
                email, true, CancellationToken.None));

        public static PatientAccountIdentity Account(string email) =>
            new(PatientIdentityProvider.Email,
                Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("email:" + email))));

        public Task CreateLinkAsync(PatientAccountIdentity account, Guid patientId) =>
            CreateAsync(new PatientAccountLink(Guid.NewGuid(), account.SubjectHash, account.Provider, patientId,
                ClinicId, PortalProfileRelationship.Self, null, null, UtcNow, null, null, null, null),
                CancellationToken.None);

        public Task<bool> StartSessionAsync(PatientAccountIdentity account, string sessionHash,
            DateTimeOffset expiresAt, DateTimeOffset now, bool create, CancellationToken ct)
        {
            var exists = _sessions.ContainsKey(account);
            if (create || exists) _sessions[account] = (sessionHash, expiresAt);
            return Task.FromResult(create || exists);
        }

        Task<PatientAccountIdentity?> IPatientAccountRepository.FindSessionAsync(string hash, DateTimeOffset now,
            CancellationToken ct) =>
            Task.FromResult<PatientAccountIdentity?>(_sessions.FirstOrDefault(pair =>
                pair.Value.Hash == hash && pair.Value.Expiry > now).Key);

        public Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct) =>
            Task.FromResult<string?>(null);

        public Task<bool> TryBeginOnboardingAsync(PatientAccountIdentity account, DateTimeOffset now, TimeSpan lease,
            CancellationToken ct)
        {
            if (_onboardingClaims.TryGetValue(account.SubjectHash, out var claimedAt) && now - claimedAt < lease)
                return Task.FromResult(false);
            _onboardingClaims[account.SubjectHash] = now;
            return Task.FromResult(true);
        }

        public Task RevokeSessionAsync(string hash, CancellationToken ct) => Task.CompletedTask;

        public Task<PatientPortalIdentity?> FindLinkedAccountAsync(PatientAccountIdentity account,
            CancellationToken ct) => Task.FromResult(Links.GetValueOrDefault(account));

        public Task<IReadOnlyList<PatientAccountLink>> GetByAccountAsync(string hash, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<PatientAccountLink>>(_accountLinks.Values
                .Where(link => link.AccountSubjectHash == hash).ToArray());

        public Task<IReadOnlyList<PatientAccountLink>> GetByPatientAsync(Guid clinicId, Guid patientId,
            CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<PatientAccountLink>>(_accountLinks.Values
                .Where(link => link.ClinicId == clinicId && link.PatientId == patientId).ToArray());

        public Task<PatientAccountLink?> FindAsync(string hash, Guid patientId, CancellationToken ct) =>
            Task.FromResult(_accountLinks.GetValueOrDefault((hash, patientId)));

        public Task CreateAsync(PatientAccountLink link, CancellationToken ct)
        {
            if (!_accountLinks.TryAdd((link.AccountSubjectHash, link.PatientId), link))
                throw new DuplicateIdentityException(new InvalidOperationException("Duplicate link."));
            return Task.CompletedTask;
        }

        public Task TouchAsync(string hash, Guid patientId, DateTimeOffset now, CancellationToken ct)
        {
            if (_accountLinks.TryGetValue((hash, patientId), out var link))
                _accountLinks[(hash, patientId)] = link with { LastUsedAt = now };
            return Task.CompletedTask;
        }

        public Task<bool> DeleteAsync(string hash, Guid patientId, CancellationToken ct) =>
            Task.FromResult(_accountLinks.Remove((hash, patientId)));

        public Task DeleteByPatientAsync(Guid clinicId, Guid patientId, CancellationToken ct)
        {
            foreach (var key in _accountLinks
                         .Where(pair => pair.Value.ClinicId == clinicId && pair.Value.PatientId == patientId)
                         .Select(pair => pair.Key).ToArray())
                _accountLinks.Remove(key);
            return Task.CompletedTask;
        }

        public Task<Clinic?> GetByIdAsync(Guid id, CancellationToken ct) =>
            Task.FromResult(_clinics.GetValueOrDefault(id));

        public Task<IReadOnlyList<Clinic>> GetAllAsync(bool activeOnly, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Clinic>>(_clinics.Values
                .Where(clinic => !activeOnly || clinic.IsActive).ToArray());

        public Task AppendAsync(AuditEntry entry, CancellationToken ct)
        {
            AuditEntries.Add(entry);
            return Task.CompletedTask;
        }

        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);

        Task<PatientPortalAccessState?> IPatientPortalAccessRepository.GetStateAsync(PatientPortalIdentity identity,
            CancellationToken ct) => Task.FromResult<PatientPortalAccessState?>(new(null, null, IsLocked: _locked.Contains(identity)));
        public Task<bool> IsAccountLockedAsync(PatientAccountIdentity account, CancellationToken ct)
        {
            var identities = _accountLinks.Values
                .Where(link => link.AccountSubjectHash == account.SubjectHash)
                .Select(link => new PatientPortalIdentity(link.PatientId, link.ClinicId))
                .Distinct().ToList();
            if (Links.TryGetValue(account, out var legacy) && !identities.Contains(legacy)) identities.Add(legacy);
            return Task.FromResult(identities.Count > 0 && identities.All(_locked.Contains));
        }

        public Task<bool> IsLockedAsync(PatientPortalIdentity identity, CancellationToken ct) =>
            Task.FromResult(_locked.Contains(identity));
        public Task SetLockedAsync(PatientPortalIdentity identity, bool locked, Guid staffId, DateTimeOffset now,
            CancellationToken ct)
        {
            if (locked) _locked.Add(identity);
            else _locked.Remove(identity);
            return Task.CompletedTask;
        }
        public Task ApproveEmailAsync(PatientPortalIdentity identity, string emailHash, DateTimeOffset until,
            CancellationToken ct) => throw new NotSupportedException();
        public Task<PatientPortalIdentity?> IssueEmailCodeAsync(string emailHash, string inviteHash,
            DateTimeOffset now, DateTimeOffset expiresAt, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> ReserveLoginCodeAsync(PatientPortalIdentity identity, string? requiredApproval,
            string codeHash, DateTimeOffset now, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> OpenRecordSessionAsync(PatientPortalIdentity identity, string? codeHash, string sessionHash,
            DateTimeOffset now, DateTimeOffset expiresAt, CancellationToken ct) => throw new NotSupportedException();
        public Task IssueAsync(PatientPortalIdentity identity, string hash, DateTimeOffset expiresAt,
            CancellationToken ct) => throw new NotSupportedException();
        public Task RevokeAsync(PatientPortalIdentity identity, CancellationToken ct) => throw new NotSupportedException();
        public Task<PatientPortalIdentity?> RedeemAsync(string hash, DateTimeOffset now, string session,
            DateTimeOffset expires, DateTimeOffset? google, DateTimeOffset? otp, CancellationToken ct) =>
            throw new NotSupportedException();
        public Task<PatientPortalIdentity?> RedeemInvitationAsync(string hash, DateTimeOffset now,
            CancellationToken ct) => throw new NotSupportedException();
        public Task<PatientPortalIdentity?> FindInvitationAsync(string hash, DateTimeOffset now,
            CancellationToken ct) => throw new NotSupportedException();
        public Task StoreGoogleChallengeAsync(string hash, DateTimeOffset expires, CancellationToken ct) =>
            throw new NotSupportedException();
        public Task<bool> ConsumeGoogleChallengeAsync(string hash, DateTimeOffset now, CancellationToken ct) =>
            throw new NotSupportedException();
        Task<PatientPortalIdentity?> IPatientPortalAccessRepository.FindSessionAsync(string hash,
            DateTimeOffset now, CancellationToken ct) => Task.FromResult<PatientPortalIdentity?>(null);
        public Task<PatientPortalIdentity?> FindOtpCandidateAsync(string hash, DateTimeOffset now,
            CancellationToken ct) => throw new NotSupportedException();
        public Task<PatientPortalIdentity?> FindOtpOwnerAsync(string hash, CancellationToken ct) =>
            throw new NotSupportedException();
        public Task<bool> LinkOtpAsync(PatientPortalIdentity identity, string hash, string phone,
            DateTimeOffset now, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> StartOtpSessionAsync(PatientPortalIdentity identity, string phone, string hash,
            DateTimeOffset expires, CancellationToken ct) => throw new NotSupportedException();
        public Task ClearOtpContactAsync(PatientPortalIdentity identity, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<PagedResult<Clinic>> GetPagedAsync(int page, int size, string? search, bool? active,
            CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> NameExistsAsync(string name, Guid? exclude, CancellationToken ct) =>
            throw new NotSupportedException();
        public Task AddAsync(Clinic clinic, CancellationToken ct) => throw new NotSupportedException();
        public Task ReplaceAsync(Clinic clinic, CancellationToken ct) => throw new NotSupportedException();
        public Task DeleteAsync(Guid id, CancellationToken ct) => throw new NotSupportedException();

        public Task<PagedResult<AuditEntry>> ListAsync(PagedQuery page, Guid? actor, string? operation,
            DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct,
            Guid? clinicId = null, IReadOnlyCollection<Guid>? clinicActorIds = null) => throw new NotSupportedException();
        public Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}
