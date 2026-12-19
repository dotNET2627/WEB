using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.PatientPortal;
using Xunit;

namespace DentalManagement.Application.Tests;

public sealed class PatientCredentialsTests
{
    [Fact]
    public async Task RegistrationNormalizesEmailAndRejectsDuplicatesWithoutChangingThePassword()
    {
        var store = new Store();
        var service = new PatientCredentials(store, store, store, store, store);
        var registered = await service.RegisterAsync(" Test Patient ", " TEST@example.test ", "long-password", CancellationToken.None);
        Assert.True(registered.IsSuccess);
        Assert.Equal("Test Patient", store.FullName);
        Assert.Equal("hashed:long-password", store.Credential!.PasswordHash);
        Assert.False((await service.RegisterAsync("Other", "test@example.test", "other-password", CancellationToken.None)).IsSuccess);
        Assert.True((await service.LoginAsync("Test@Example.Test", "long-password", CancellationToken.None)).IsSuccess);
        Assert.False((await service.LoginAsync("test@example.test", "other-password", CancellationToken.None)).IsSuccess);
        Assert.False((await service.LoginAsync("other@example.test", "long-password", CancellationToken.None)).IsSuccess);
        Assert.Equal(1, store.DummyCalls);
        Assert.Equal(PatientIdentityProvider.Email, store.LastIdentity!.Provider);
    }

    [Fact]
    public async Task LockedAccountCannotLoginWithPassword()
    {
        var store = new Store();
        var service = new PatientCredentials(store, store, store, store, store);
        Assert.True((await service.RegisterAsync("Locked", "locked@example.test", "long-password", CancellationToken.None)).IsSuccess);
        var starts = store.SessionStarts;
        store.AccountLocked = true;
        var denied = await service.LoginAsync("locked@example.test", "long-password", CancellationToken.None);
        Assert.Equal("portal.locked", denied.Error?.Code);
        Assert.Equal(starts, store.SessionStarts);
        Assert.Equal("account.invalid_login",
            (await service.LoginAsync("locked@example.test", "wrong-password", CancellationToken.None)).Error?.Code);
        Assert.Equal(starts, store.SessionStarts);
    }

    [Theory]
    [InlineData("", "patient@example.test", "long-password")]
    [InlineData("Patient", "invalid-email", "long-password")]
    [InlineData("Patient", "patient@example.test", "short")]
    [InlineData("Patient", "patient@example.test", "            ")]
    public async Task InvalidRegistrationDoesNotWriteAnAccount(string name, string email, string password)
    {
        var store = new Store();
        Assert.False((await new PatientCredentials(store, store, store, store, store)
            .RegisterAsync(name, email, password, CancellationToken.None)).IsSuccess);
        Assert.Null(store.Credential);
    }

    private sealed class Store : IPatientCredentialRepository, IPatientAccountRepository, IPatientAccountLock, IPasswordHasher, IClock
    {
        public PatientCredential? Credential { get; private set; }
        public string? FullName { get; private set; }
        public PatientAccountIdentity? LastIdentity { get; private set; }
        public int DummyCalls { get; private set; }
        public int SessionStarts { get; private set; }
        public bool AccountLocked { get; set; }
        public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
        public Task<bool> IsAccountLockedAsync(PatientAccountIdentity account, CancellationToken ct) => Task.FromResult(AccountLocked);

        public Task<bool> CreateAsync(PatientCredential credential, string name, DateTimeOffset now, CancellationToken ct)
        {
            if (Credential is not null) return Task.FromResult(false);
            Credential = credential;
            FullName = name;
            return Task.FromResult(true);
        }
        public Task<PatientCredential?> FindAsync(string hash, CancellationToken ct) =>
            Task.FromResult(Credential?.SubjectHash == hash ? Credential : null);
        public Task<bool> StartSessionAsync(PatientAccountIdentity account, string hash, DateTimeOffset expires,
            DateTimeOffset now, bool create, CancellationToken ct)
        {
            LastIdentity = account;
            SessionStarts++;
            Assert.False(create);
            return Task.FromResult(Credential?.SubjectHash == account.SubjectHash);
        }
        public Task<PatientAccountIdentity?> FindSessionAsync(string hash, DateTimeOffset now, CancellationToken ct) => throw new NotSupportedException();
        public Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct) =>
            Task.FromResult(FullName);
        public Task<bool> TryBeginOnboardingAsync(PatientAccountIdentity account, DateTimeOffset now, TimeSpan lease,
            CancellationToken ct) => Task.FromResult(true);
        public Task RevokeSessionAsync(string hash, CancellationToken ct) => throw new NotSupportedException();
        public string Hash(string password) => "hashed:" + password;
        public bool Verify(string password, string hash) => hash == Hash(password);
        public void PerformDummyVerification() => DummyCalls++;
    }
}
