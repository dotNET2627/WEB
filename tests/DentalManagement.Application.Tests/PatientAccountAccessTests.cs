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

public sealed class PatientAccountAccessTests
{
    [Fact]
    public async Task RecordLoginChecksBirthdayAndOnlySkipsForExplicitDemoWithoutEmail()
    {
        var world = new PortalFixture();
        var mail = new Mailbox();
        var patient = world.Record;
        patient.Verify(Guid.NewGuid(), "BN-000001", world.UtcNow);
        patient.UpdateContact(patient.FullName, null, new DateOnly(1990, 5, 15));
        var login = world.RecordLogin(mail, true);
        var request = new RecordLoginRequest("lookup", "bn-000001", "15051990", null, null);
        var ct = CancellationToken.None;
        Assert.True((await login.RunAsync(request, null, ct)).Value!.CanSkip);
        Assert.True((await login.RunAsync(request with { BirthDate = "15051991" }, null, ct)).IsFailure);
        var skip = request with { Action = "skip", BirthDate = "15/05/1990" };
        Assert.True((await world.RecordLogin(mail, false).RunAsync(skip, null, ct)).IsFailure);
        Assert.NotNull((await login.RunAsync(skip, null, ct)).Value!.Session);
        patient.SetEmail("demo@example.com");
        Assert.True((await login.RunAsync(skip, null, ct)).IsFailure);
        Assert.Empty(mail.Messages);
    }

    [Fact]
    public async Task RecordLoginUsesStoredAddressAndConsumesCodeOnce()
    {
        var world = new PortalFixture();
        var mail = new Mailbox();
        var patient = world.Record;
        patient.Verify(Guid.NewGuid(), "BN-000003", world.UtcNow);
        patient.UpdateContact(patient.FullName, null, new DateOnly(2002, 8, 3));
        patient.SetEmail(" Demo@Example.com ");
        var login = world.RecordLogin(mail, false);
        var request = new RecordLoginRequest("lookup", "BN-000003", "03082002", "other@example.com", null);
        var ct = CancellationToken.None;
        Assert.Equal("d***@example.com", (await login.RunAsync(request, null, ct)).Value!.EmailHint);
        Assert.True((await login.RunAsync(request with { Action = "send" }, null, ct)).IsSuccess);
        var message = Assert.Single(mail.Messages);
        Assert.Equal("demo@example.com", message.Recipient);
        var verify = request with { Action = "verify", Code = message.Code };
        Assert.NotNull((await login.RunAsync(verify, null, ct)).Value!.Session);
        Assert.True((await login.RunAsync(verify, null, ct)).IsFailure);
    }

    [Fact]
    public async Task RecordLoginOnlySavesAMissingAddressAfterBothApprovalAndEmailProof()
    {
        var world = new PortalFixture();
        var mail = new Mailbox();
        var patient = world.Record;
        patient.Verify(Guid.NewGuid(), "BN-000002", world.UtcNow);
        patient.UpdateContact(patient.FullName, null, new DateOnly(1985, 11, 20));
        var login = world.RecordLogin(mail, false);
        var request = new RecordLoginRequest("send", "BN-000002", "20111985", "demo@example.com", null);
        var ct = CancellationToken.None;
        Assert.True((await login.RunAsync(request, null, ct)).IsFailure);
        Assert.Empty(mail.Messages);
        await world.Service.ApproveEmailAsync(world.PatientIdentity, request.Email, Guid.NewGuid(), null, ct);
        Assert.True((await login.RunAsync(request, null, ct)).IsSuccess);
        Assert.Null(patient.Email);
        var verify = request with { Action = "verify", Code = Assert.Single(mail.Messages).Code };
        Assert.True((await login.RunAsync(verify with { Email = "other@example.com" }, null, ct)).IsFailure);
        Assert.NotNull((await login.RunAsync(verify, null, ct)).Value!.Session);
        Assert.Equal(request.Email, patient.Email);
    }

    [Fact]
    public async Task LockingOneProfileBlocksOnlyThatProfileAndUnlockRestoresExistingLink()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var session = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "lock@example.com", true, ct));
        var first = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, first.Code, null, ct));
        var secondClinic = world.AddPatient("Chi nhánh hai");
        var second = (await service.IssueAsync(secondClinic, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, second.Code, null, ct));
        var staff = Guid.NewGuid();

        Assert.True((await service.SetLockedAsync(world.PatientIdentity, true, staff, "127.0.0.1", ct)).IsSuccess);
        Assert.True((await service.GetStateAsync(world.PatientIdentity, ct)).Value!.IsLocked);
        Assert.Equal(PortalAccessStatus.ProfileNotFound,
            (await service.ResolveAsync(session.Token, world.PatientIdentity.PatientId, ct)).Status);
        var onlySecond = await service.ResolveAsync(session.Token, null, ct);
        Assert.Equal(PortalAccessStatus.Authenticated, onlySecond.Status);
        Assert.Equal(secondClinic, onlySecond.Identity);

        Assert.True((await service.SetLockedAsync(world.PatientIdentity, false, staff, "127.0.0.1", ct)).IsSuccess);
        Assert.False((await service.GetStateAsync(world.PatientIdentity, ct)).Value!.IsLocked);
        Assert.Equal(world.PatientIdentity,
            (await service.ResolveAsync(session.Token, world.PatientIdentity.PatientId, ct)).Identity);
        Assert.Equal(PortalAccessStatus.ProfileRequired, (await service.ResolveAsync(session.Token, null, ct)).Status);
    }

    [Fact]
    public async Task LockedProfileRejectsRecordLoginUntilUnlocked()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var patient = world.Record;
        patient.Verify(Guid.NewGuid(), "BN-000009", world.UtcNow);
        patient.UpdateContact(patient.FullName, null, new DateOnly(1990, 5, 15));
        var login = world.RecordLogin(new Mailbox { Configured = false }, true);
        var lookup = new RecordLoginRequest("lookup", "BN-000009", "15051990", null, null);

        Assert.True((await world.Service.SetLockedAsync(world.PatientIdentity, true, Guid.NewGuid(), null, ct)).IsSuccess);
        var blocked = await login.RunAsync(lookup, null, ct);
        Assert.Equal("locked", blocked.Error?.Code);

        Assert.True((await world.Service.SetLockedAsync(world.PatientIdentity, false, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.True((await login.RunAsync(lookup, null, ct)).IsSuccess);
    }

    [Fact]
    public async Task LockedProfileDoesNotConsumeLegacyInvitationWhenRedeeming()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var invite = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;

        Assert.True((await service.SetLockedAsync(world.PatientIdentity, true, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.Null(await service.RedeemAsync(invite.Code, ct));

        Assert.True((await service.SetLockedAsync(world.PatientIdentity, false, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.NotNull(await service.RedeemAsync(invite.Code, ct));
    }

    [Fact]
    public async Task AccountIsLockedOnlyWhenAllLinkedProfilesAreLocked()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var session = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "all-locked@example.com", true, ct));
        var first = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, first.Code, null, ct));
        var secondClinic = world.AddPatient("Chi nhánh hai");
        var second = (await service.IssueAsync(secondClinic, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, second.Code, null, ct));
        var account = (await service.AuthenticateAccountAsync(session.Token, ct))!;

        Assert.False(await service.IsAccountLockedAsync(account, ct));
        Assert.True((await service.SetLockedAsync(world.PatientIdentity, true, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.False(await service.IsAccountLockedAsync(account, ct));
        Assert.NotNull(await service.AuthenticateAsync(session.Token, ct));
        Assert.True((await service.SetLockedAsync(secondClinic, true, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.True(await service.IsAccountLockedAsync(account, ct));
        Assert.Null(await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "all-locked@example.com", false, ct));

        Assert.True((await service.SetLockedAsync(world.PatientIdentity, false, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.False(await service.IsAccountLockedAsync(account, ct));
        Assert.NotNull(await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "all-locked@example.com", false, ct));
    }

    [Fact]
    public async Task LockedProfileRejectsEmailApprovalAndInviteLinkUntilUnlocked()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var session = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "lock-link@example.com", true, ct));
        var invite = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;

        Assert.True((await service.SetLockedAsync(world.PatientIdentity, true, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.True((await service.ApproveEmailAsync(world.PatientIdentity, "lock@example.com", Guid.NewGuid(), null, ct)).IsFailure);
        Assert.False(await service.LinkAccountAsync(session.Token, invite.Code, null, ct));

        Assert.True((await service.SetLockedAsync(world.PatientIdentity, false, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.True(await service.LinkAccountAsync(session.Token, invite.Code, null, ct));
    }

    private sealed class Mailbox : IPortalEmailSender
    {
        public bool Configured { get; set; } = true;
        public List<(string Recipient, string Code)> Messages { get; } = [];
        public Task<bool> SendAsync(string recipient, string code, CancellationToken ct)
        {
            Messages.Add((recipient, code));
            return Task.FromResult(true);
        }
    }

    [Fact]
    public async Task EmailCodeRequiresApprovalAndBindsOnlyTheRequestingAccountOnce()
    {
        var world = new PortalFixture();
        var service = world.Service;
        var ct = CancellationToken.None;
        var mail = new Mailbox();
        const string email = "test@example.com";
        var user = (await service.StartAccountSessionAsync(PatientIdentityProvider.Email, email, true, ct))!;
        var other = (await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "other@example.com", true, ct))!;
        Assert.True((await service.SendEmailCodeAsync(user.Token, email, null, mail, ct)).IsFailure);
        Assert.True((await service.ApproveEmailAsync(world.PatientIdentity, email, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.True((await service.SendEmailCodeAsync(null, email, null, mail, ct)).IsFailure);
        Assert.True((await service.SendEmailCodeAsync(other.Token, email, null, mail, ct)).IsFailure);
        Assert.Empty(mail.Messages);
        Assert.True((await service.SendEmailCodeAsync(user.Token, "  TEST@example.com ", null, mail, ct)).IsSuccess);
        Assert.True((await service.SendEmailCodeAsync(user.Token, email, null, mail, ct)).IsFailure);
        var message = Assert.Single(mail.Messages);
        Assert.Equal(email, message.Recipient);
        Assert.Matches("^[0-9A-F]{12}$", message.Code);
        Assert.Null(await service.RedeemAsync(message.Code, ct));
        Assert.False(await service.LinkAccountAsync(other.Token, message.Code, null, ct));
        Assert.True(await service.LinkAccountAsync(user.Token, message.Code.ToLowerInvariant(), null, ct));
        Assert.Equal(world.PatientIdentity, await service.AuthenticateAsync(user.Token, ct));
        Assert.False(await service.LinkAccountAsync(user.Token, message.Code, null, ct));
    }

    [Fact]
    public async Task EmailCodeExpiresAndUnconfiguredMailNeverSends()
    {
        var world = new PortalFixture();
        var ct = CancellationToken.None;
        var mail = new Mailbox { Configured = false };
        const string email = "test@example.com";
        var service = world.Service;
        var user = (await service.StartAccountSessionAsync(PatientIdentityProvider.Email, email, true, ct))!;
        await service.ApproveEmailAsync(world.PatientIdentity, email, Guid.NewGuid(), null, ct);
        Assert.Equal("portal.mail_unavailable", (await service.SendEmailCodeAsync(user.Token, email, null, mail, ct)).Error?.Code);
        Assert.Empty(mail.Messages);
        mail.Configured = true;
        Assert.True((await service.SendEmailCodeAsync(user.Token, email, null, mail, ct)).IsSuccess);
        world.UtcNow = world.UtcNow.AddMinutes(15);
        Assert.False(await service.LinkAccountAsync(user.Token, mail.Messages.Single().Code, null, ct));
        world.UtcNow = world.UtcNow.AddHours(24);
        Assert.True((await service.SendEmailCodeAsync(user.Token, email, null, mail, ct)).IsFailure);
    }

    [Theory]
    [InlineData(PatientIdentityProvider.Google)]
    [InlineData(PatientIdentityProvider.Email)]
    public async Task AccountNeedsAnUnusedInvitationBeforeItCanReadClinicRecords(PatientIdentityProvider provider)
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;

        Assert.Null(await service.StartAccountSessionAsync(provider, "external-subject", false, ct));
        var session = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(provider, "external-subject", true, ct));
        Assert.NotNull(await service.AuthenticateAccountAsync(session.Token, ct));
        Assert.Null(await service.AuthenticateAsync(session.Token, ct));

        var invitation = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        Assert.False(await service.LinkAccountAsync(session.Token, new string('A', 64), null, ct));
        Assert.True(await service.LinkAccountAsync(session.Token, invitation.Code, null, ct));
        Assert.False(await service.LinkAccountAsync(session.Token, invitation.Code, null, ct));
        Assert.Equal(world.PatientIdentity, await service.AuthenticateAsync(session.Token, ct));

        var second = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(provider, "external-subject", false, ct));
        Assert.Null(await service.AuthenticateAccountAsync(session.Token, ct));
        Assert.Equal(world.PatientIdentity, await service.AuthenticateAsync(second.Token, ct));

        await service.RevokeAsync(world.PatientIdentity, Guid.NewGuid(), null, ct);
        Assert.Null(await service.AuthenticateAsync(second.Token, ct));
        Assert.NotNull(await service.AuthenticateAccountAsync(second.Token, ct));
        await service.LogoutAsync(second.Token, ct);
        Assert.Null(await service.AuthenticateAccountAsync(second.Token, ct));
    }

    [Fact]
    public async Task AccountCanManageProfilesAtDifferentClinicsAndMustSelectOne()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var session = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "multi@example.com", true, ct));

        var first = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, first.Code, null, ct));

        var secondClinic = world.AddPatient("Chi nhánh hai");
        var second = (await service.IssueAsync(secondClinic, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, second.Code, null, ct));

        var ambiguous = await service.ResolveAsync(session.Token, null, ct);
        Assert.Equal(PortalAccessStatus.ProfileRequired, ambiguous.Status);
        Assert.Equal(2, ambiguous.Profiles!.Count);

        var selectedFirst = await service.ResolveAsync(session.Token, world.PatientIdentity.PatientId, ct);
        Assert.Equal(PortalAccessStatus.Authenticated, selectedFirst.Status);
        Assert.Equal(world.PatientIdentity, selectedFirst.Identity);

        var selectedSecond = await service.ResolveAsync(session.Token, secondClinic.PatientId, ct);
        Assert.Equal(PortalAccessStatus.Authenticated, selectedSecond.Status);
        Assert.Equal(secondClinic, selectedSecond.Identity);

        Assert.Equal(PortalAccessStatus.ProfileNotFound,
            (await service.ResolveAsync(session.Token, Guid.NewGuid(), ct)).Status);
    }

    [Fact]
    public async Task IssuingANewInvitationKeepsExistingLinks()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var session = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "keep@example.com", true, ct));
        var invitation = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, invitation.Code, null, ct));

        Assert.True((await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).IsSuccess);
        Assert.Equal(world.PatientIdentity, await service.AuthenticateAsync(session.Token, ct));
    }

    [Fact]
    public async Task RevokingOneProfileKeepsOtherLinks()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var session = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "revoke@example.com", true, ct));
        var first = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        var secondClinic = world.AddPatient("Chi nhánh hai");
        var second = (await service.IssueAsync(secondClinic, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(session.Token, first.Code, null, ct));
        Assert.True(await service.LinkAccountAsync(session.Token, second.Code, null, ct));

        await service.RevokeAsync(world.PatientIdentity, Guid.NewGuid(), null, ct);

        Assert.Equal(PortalAccessStatus.Authenticated, (await service.ResolveAsync(session.Token, null, ct)).Status);
        Assert.Equal(secondClinic, await service.AuthenticateAsync(session.Token, ct));
    }

    [Fact]
    public async Task TwoAccountsCanManageTheSameProfile()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var service = world.Service;
        var first = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "parent-a@example.com", true, ct));
        var second = Assert.IsType<PortalSession>(
            await service.StartAccountSessionAsync(PatientIdentityProvider.Email, "parent-b@example.com", true, ct));

        var firstInvite = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(first.Token, firstInvite.Code, null, ct));

        var secondInvite = (await service.IssueAsync(world.PatientIdentity, Guid.NewGuid(), null, ct)).Value!;
        Assert.True(await service.LinkAccountAsync(second.Token, secondInvite.Code, null, ct));

        Assert.Equal(world.PatientIdentity, await service.AuthenticateAsync(first.Token, ct));
        Assert.Equal(world.PatientIdentity, await service.AuthenticateAsync(second.Token, ct));
    }

    [Fact]
    public async Task LegacyGoogleLinkWorksWhileRetiredProviderCannotSignInOrUseOldSessions()
    {
        var ct = CancellationToken.None;
        var world = new PortalFixture();
        var googleHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("google:existing")));
        world.Links[new(PatientIdentityProvider.Google, googleHash)] = world.PatientIdentity;

        var google = Assert.IsType<PortalSession>(
            await world.Service.StartAccountSessionAsync(PatientIdentityProvider.Google, "existing", false, ct));
        Assert.Equal(world.PatientIdentity, await world.Service.AuthenticateAsync(google.Token, ct));

        Assert.Null(await world.Service.StartAccountSessionAsync(PatientIdentityProvider.Microsoft, "existing", true, ct));
        var legacyAccount = new PatientAccountIdentity(PatientIdentityProvider.Microsoft, googleHash);
        var legacyToken = new string('B', 64);
        var legacyTokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(legacyToken)));
        world.Links[legacyAccount] = world.PatientIdentity;
        await world.StartSessionAsync(legacyAccount, legacyTokenHash, world.UtcNow.AddDays(1), world.UtcNow, true, ct);
        Assert.Null(await world.Service.AuthenticateAccountAsync(legacyToken, ct));
        Assert.Null(await world.Service.AuthenticateAsync(legacyToken, ct));
        Assert.False(await world.Service.ConsumeExternalChallengeAsync(PatientIdentityProvider.Microsoft, legacyToken, ct));
    }

    private sealed class PortalFixture : IPatientAccountRepository, IPatientPortalAccessRepository,
        IPatientAccountLinkRepository, IClinicRepository, IAuditRepository, IClock, ITransactionRunner
    {
        private readonly Dictionary<Guid, Clinic> _clinics = [];
        private readonly FakePatientRepository _patients = new();
        private readonly Dictionary<PatientAccountIdentity, (string Hash, DateTimeOffset Expiry)> _sessions = [];
        private readonly Dictionary<string, (PatientPortalIdentity Identity, DateTimeOffset Expiry)> _invites = [];
        private readonly Dictionary<(string Hash, Guid PatientId), PatientAccountLink> _accountLinks = [];
        private readonly HashSet<PatientPortalIdentity> _locked = [];
        public Dictionary<PatientAccountIdentity, PatientPortalIdentity> Links { get; } = [];
        public PatientPortalIdentity PatientIdentity { get; }
        public PatientPortalAccess Service { get; }
        public Patient Record => _patients.Patients.Single(p => p.Id == PatientIdentity.PatientId);
        public PatientRecordLogin RecordLogin(IPortalEmailSender sender, bool demo) => new(_patients, this, this,
            this, this, sender, new(demo ? new HashSet<Guid> { PatientIdentity.PatientId } : new HashSet<Guid>()), this);
        private (string Code, DateTimeOffset Sent)? _recordCode;

        public Task<bool> ReserveLoginCodeAsync(PatientPortalIdentity identity, string? approval, string codeHash,
            DateTimeOffset now, CancellationToken ct)
        {
            if (approval != null && (_approval?.Hash != approval || _approval?.Until <= now)) return Task.FromResult(false);
            if (_recordCode?.Sent > now.AddMinutes(-1)) return Task.FromResult(false);
            _recordCode = (codeHash, now);
            return Task.FromResult(true);
        }

        public Task<bool> OpenRecordSessionAsync(PatientPortalIdentity identity, string? codeHash, string sessionHash,
            DateTimeOffset now, DateTimeOffset expiresAt, CancellationToken ct)
        {
            if (codeHash != null && (_recordCode?.Code != codeHash || _recordCode?.Sent <= now.AddMinutes(-15)))
                return Task.FromResult(false);
            _recordCode = null;
            return Task.FromResult(true);
        }
        public DateTimeOffset UtcNow { get; set; } = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

        public PortalFixture()
        {
            PatientIdentity = AddPatient("Clinic test");
            var resolver = new PortalProfileResolver(this, this, this, _patients, this, this);
            Service = new(this, this, resolver, _patients, this, this, this, this, this);
        }

        public PatientPortalIdentity AddPatient(string clinicName)
        {
            var clinic = new Clinic(Guid.NewGuid(), clinicName, "Address test");
            _clinics[clinic.Id] = clinic;
            var identity = new PatientPortalIdentity(Guid.NewGuid(), clinic.Id);
            var patient = new Patient(identity.PatientId, "Patient " + clinicName,
                PatientSource.Staff, PatientVerificationStatus.Pending);
            patient.AddClinic(identity.ClinicId, null, null, DateTimeOffset.UtcNow);
            _patients.Patients.Add(patient);
            return identity;
        }

        public Task<bool> StartSessionAsync(PatientAccountIdentity account, string sessionHash, DateTimeOffset expiresAt,
            DateTimeOffset now, bool create, CancellationToken ct)
        {
            var exists = _sessions.ContainsKey(account);
            if (create || exists) _sessions[account] = (sessionHash, expiresAt);
            return Task.FromResult(create || exists);
        }

        Task<PatientAccountIdentity?> IPatientAccountRepository.FindSessionAsync(string hash, DateTimeOffset now, CancellationToken ct) =>
            Task.FromResult<PatientAccountIdentity?>(_sessions.FirstOrDefault(pair => pair.Value.Hash == hash && pair.Value.Expiry > now).Key);

        public Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct) =>
            Task.FromResult<string?>(null);

        public Task<bool> TryBeginOnboardingAsync(PatientAccountIdentity account, DateTimeOffset now, TimeSpan lease,
            CancellationToken ct) => Task.FromResult(true);

        public Task RevokeSessionAsync(string hash, CancellationToken ct)
        {
            var account = _sessions.FirstOrDefault(pair => pair.Value.Hash == hash).Key;
            if (account is not null) _sessions[account] = (string.Empty, UtcNow);
            return Task.CompletedTask;
        }

        public Task<PatientPortalIdentity?> FindLinkedAccountAsync(PatientAccountIdentity account, CancellationToken ct) =>
            Task.FromResult(Links.GetValueOrDefault(account));

        private (PatientPortalIdentity Identity, string Hash, DateTimeOffset Until)? _approval;
        private DateTimeOffset? _sentAt;

        public Task ApproveEmailAsync(PatientPortalIdentity identity, string emailHash, DateTimeOffset until, CancellationToken ct)
        {
            _approval = (identity, emailHash, until);
            _sentAt = null;
            return Task.CompletedTask;
        }

        public Task<PatientPortalIdentity?> IssueEmailCodeAsync(string emailHash, string inviteHash,
            DateTimeOffset now, DateTimeOffset expiresAt, CancellationToken ct)
        {
            if (_approval is not { } approval || approval.Hash != emailHash || approval.Until <= now ||
                _sentAt > now.AddMinutes(-1)) return Task.FromResult<PatientPortalIdentity?>(null);
            _invites[inviteHash] = (approval.Identity, expiresAt);
            _sentAt = now;
            return Task.FromResult<PatientPortalIdentity?>(approval.Identity);
        }

        public Task IssueAsync(PatientPortalIdentity identity, string hash, DateTimeOffset expiresAt, CancellationToken ct)
        {
            _invites[hash] = (identity, expiresAt);
            return Task.CompletedTask;
        }

        public Task<PatientPortalIdentity?> FindInvitationAsync(string hash, DateTimeOffset now, CancellationToken ct) =>
            Task.FromResult(_invites.TryGetValue(hash, out var invite) && invite.Expiry > now ? invite.Identity : null);

        public Task<PatientPortalIdentity?> RedeemInvitationAsync(string hash, DateTimeOffset now, CancellationToken ct)
        {
            if (!_invites.TryGetValue(hash, out var invite) || invite.Expiry <= now)
                return Task.FromResult<PatientPortalIdentity?>(null);
            _invites.Remove(hash);
            return Task.FromResult<PatientPortalIdentity?>(invite.Identity);
        }

        public Task RevokeAsync(PatientPortalIdentity identity, CancellationToken ct)
        {
            var account = Links.FirstOrDefault(pair => pair.Value == identity).Key;
            if (account is not null) Links.Remove(account);
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<PatientAccountLink>> GetByAccountAsync(string hash, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<PatientAccountLink>>(_accountLinks.Values
                .Where(link => link.AccountSubjectHash == hash).ToArray());

        public Task<IReadOnlyList<PatientAccountLink>> GetByPatientAsync(Guid clinicId, Guid patientId, CancellationToken ct) =>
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

        Task<PatientPortalIdentity?> IPatientPortalAccessRepository.FindSessionAsync(string hash, DateTimeOffset now, CancellationToken ct) =>
            Task.FromResult<PatientPortalIdentity?>(null);

        public Task<Clinic?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(_clinics.GetValueOrDefault(id));
        public Task AppendAsync(AuditEntry entry, CancellationToken ct) => Task.CompletedTask;
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);

        public Task<PatientPortalAccessState?> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct) =>
            Task.FromResult<PatientPortalAccessState?>(new(null, null, IsLocked: _locked.Contains(identity)));
        public Task<bool> IsAccountLockedAsync(PatientAccountIdentity account, CancellationToken ct)
        {
            var identities = _accountLinks.Values
                .Where(link => link.AccountSubjectHash == account.SubjectHash)
                .Select(link => new PatientPortalIdentity(link.PatientId, link.ClinicId)).ToList();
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
        public Task<PatientPortalIdentity?> RedeemAsync(string hash, DateTimeOffset now, string session, DateTimeOffset expires,
            DateTimeOffset? google, DateTimeOffset? otp, CancellationToken ct)
        {
            if (!_invites.TryGetValue(hash, out var invite) || invite.Expiry <= now)
                return Task.FromResult<PatientPortalIdentity?>(null);
            _invites.Remove(hash);
            return Task.FromResult<PatientPortalIdentity?>(invite.Identity);
        }
        public Task StoreGoogleChallengeAsync(string hash, DateTimeOffset expires, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> ConsumeGoogleChallengeAsync(string hash, DateTimeOffset now, CancellationToken ct) => throw new NotSupportedException();
        public Task<PatientPortalIdentity?> FindOtpCandidateAsync(string hash, DateTimeOffset now, CancellationToken ct) => throw new NotSupportedException();
        public Task<PatientPortalIdentity?> FindOtpOwnerAsync(string hash, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> LinkOtpAsync(PatientPortalIdentity identity, string hash, string phone, DateTimeOffset now, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> StartOtpSessionAsync(PatientPortalIdentity identity, string phone, string hash, DateTimeOffset expires, CancellationToken ct) => throw new NotSupportedException();
        public Task ClearOtpContactAsync(PatientPortalIdentity identity, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<Clinic>> GetAllAsync(bool active, CancellationToken ct) => throw new NotSupportedException();
        public Task<PagedResult<Clinic>> GetPagedAsync(int page, int size, string? search, bool? active, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> NameExistsAsync(string name, Guid? exclude, CancellationToken ct) => throw new NotSupportedException();
        public Task AddAsync(Clinic clinic, CancellationToken ct) => throw new NotSupportedException();
        public Task ReplaceAsync(Clinic clinic, CancellationToken ct) => throw new NotSupportedException();
        public Task DeleteAsync(Guid id, CancellationToken ct) => throw new NotSupportedException();
        public Task<PagedResult<AuditEntry>> ListAsync(PagedQuery page, Guid? actor, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct, Guid? clinicId = null, IReadOnlyCollection<Guid>? clinicActorIds = null) => throw new NotSupportedException();
        public Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct) => throw new NotSupportedException();
    }
}
