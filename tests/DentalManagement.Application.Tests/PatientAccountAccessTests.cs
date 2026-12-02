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
        IClinicRepository, IAuditRepository, IClock, ITransactionRunner
    {
        private readonly Clinic _clinic = new(Guid.NewGuid(), "Clinic test", "Address test");
        private readonly Dictionary<PatientAccountIdentity, (string Hash, DateTimeOffset Expiry)> _sessions = [];
        private readonly Dictionary<string, (PatientPortalIdentity Identity, DateTimeOffset Expiry)> _invites = [];
        public Dictionary<PatientAccountIdentity, PatientPortalIdentity> Links { get; } = [];
        public PatientPortalIdentity PatientIdentity { get; }
        public PatientPortalAccess Service { get; }
        public DateTimeOffset UtcNow { get; } = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

        public PortalFixture()
        {
            PatientIdentity = new(Guid.NewGuid(), _clinic.Id);
            var patients = new FakePatientRepository();
            patients.Patients.Add(new Patient(PatientIdentity.PatientId, PatientIdentity.ClinicId, "Patient test"));
            Service = new(this, patients, this, this, this, this, this);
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

        public Task RevokeSessionAsync(string hash, CancellationToken ct)
        {
            var account = _sessions.FirstOrDefault(pair => pair.Value.Hash == hash).Key;
            if (account is not null) _sessions[account] = (string.Empty, UtcNow);
            return Task.CompletedTask;
        }

        public Task<PatientPortalIdentity?> FindLinkedAccountAsync(PatientAccountIdentity account, CancellationToken ct) =>
            Task.FromResult(Links.GetValueOrDefault(account));

        public Task IssueAsync(PatientPortalIdentity identity, string hash, DateTimeOffset expiresAt, CancellationToken ct)
        {
            _invites[hash] = (identity, expiresAt);
            return Task.CompletedTask;
        }

        public Task<PatientPortalIdentity?> FindInvitationAsync(string hash, DateTimeOffset now, CancellationToken ct) =>
            Task.FromResult(_invites.TryGetValue(hash, out var invite) && invite.Expiry > now ? invite.Identity : null);

        public Task<bool> RedeemForAccountAsync(PatientPortalIdentity identity, string hash, PatientAccountIdentity account,
            DateTimeOffset now, CancellationToken ct)
        {
            if (Links.ContainsKey(account) || Links.ContainsValue(identity) || !_invites.Remove(hash))
                return Task.FromResult(false);

            Links.Add(account, identity);
            return Task.FromResult(true);
        }

        public Task RevokeAsync(PatientPortalIdentity identity, CancellationToken ct)
        {
            var account = Links.FirstOrDefault(pair => pair.Value == identity).Key;
            if (account is not null) Links.Remove(account);
            return Task.CompletedTask;
        }

        Task<PatientPortalIdentity?> IPatientPortalAccessRepository.FindSessionAsync(string hash, DateTimeOffset now, CancellationToken ct) =>
            Task.FromResult<PatientPortalIdentity?>(null);

        public Task<Clinic?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(id == _clinic.Id ? _clinic : null);
        public Task AppendAsync(AuditEntry entry, CancellationToken ct) => Task.CompletedTask;
        public Task ExecuteAsync(Func<CancellationToken, Task> action, CancellationToken ct) => action(ct);
        public Task<T> ExecuteAsync<T>(Func<CancellationToken, Task<T>> action, CancellationToken ct) => action(ct);

        public Task<PatientPortalAccessState?> GetStateAsync(PatientPortalIdentity identity, CancellationToken ct) => throw new NotSupportedException();
        public Task<PatientPortalIdentity?> RedeemAsync(string hash, DateTimeOffset now, string session, DateTimeOffset expires,
            DateTimeOffset? google, DateTimeOffset? otp, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> LinkGoogleAsync(PatientPortalIdentity identity, string hash, string subject, DateTimeOffset now, CancellationToken ct) => throw new NotSupportedException();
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
        public Task<PagedResult<AuditEntry>> ListAsync(PagedQuery page, Guid? actor, string? operation, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<SecurityAuditAlert>> FindAlertsAsync(DateTimeOffset since, CancellationToken ct) => throw new NotSupportedException();
    }
}
