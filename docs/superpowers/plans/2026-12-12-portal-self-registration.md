# Cổng bệnh nhân tự tạo hồ sơ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép bệnh nhân tự đăng ký, tự tạo hồ sơ `Pending` gắn chi nhánh và dùng cổng ngay, không cần mã kích hoạt; mã kích hoạt vẫn dùng cho hồ sơ đã có.

**Architecture:** Thêm `PatientOnboarding` (Application) tạo `Patient` Portal/Pending + `PatientAccountLink` trong một transaction MongoDB; API mở `GET /portal/clinics` và `POST /portal/auth/profile`; frontend thêm form onboarding sau đăng nhập, badge chưa xác minh, và nút xác minh cho nhân viên.

**Tech Stack:** .NET 10 (ASP.NET Minimal API), MongoDB replica set, Next.js 16.4.6 (App Router, client components, route handlers), Tailwind CSS 4, xUnit, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-portal-self-registration-design.md`

## Global Constraints

- Hồ sơ `Pending` **không được** có `patientCode`; `Patient` domain đã cưỡng chế (`Patient.cs:36-42`).
- Không bao giờ auto-link hồ sơ có sẵn theo SĐT/ngày sinh. Mã kích hoạt vẫn là đường duy nhất mở hồ sơ cũ.
- `Patient` + `PatientAccountLink` + audit phải nằm trong một transaction (`ITransactionRunner`).
- Giữ nguyên đăng nhập email/Google, cookie `dental_patient_session` HttpOnly, rate limit `portal-access`, kiểm tra same-origin ở route proxy.
- API trả `Cache-Control: no-store` (public) hoặc `private, no-store` (tài khoản).
- UI tiếng Việt, dùng class hiện có (`ui-field`, `ui-button-primary`, token màu Tailwind của cổng).
- Trước khi viết code frontend, đọc hướng dẫn trong `frontend/node_modules/next/dist/docs/` (yêu cầu của `frontend/AGENTS.md`). Ít nhất đọc `01-app/03-api-reference/03-file-conventions/route.md` và `01-app/02-guides/forms.md`.
- `AGENTS.md` cấm commit/push khi chưa có duyệt của người dùng. Vì vậy mỗi task kết thúc bằng kiểm thử, **không** commit; chỉ commit ở Task 6 sau khi người dùng đồng ý.
- Lệnh backend chạy từ repo root; lệnh frontend dùng `npm.cmd --prefix frontend ...` hoặc `npx --prefix frontend ...`.

## Review Focus

- **Gửi form onboarding hai lần** (double-click, retry sau timeout) không được tạo hai hồ sơ. Test: Task 1 `RejectsSecondProfileForSameAccount`; Task 4 vô hiệu nút khi đang gửi.
- **Số điện thoại nhập nhiều định dạng Việt Nam** (`090 123 4567`, `+84 90 123 4567`, `090.123.4567`) phải được chấp nhận; số sai bị từ chối mà không ghi gì. Test: Task 1 `AcceptsVietnamesePhoneFormats`, `RejectsInvalidPhoneWithoutWriting`.
- **Chi nhánh bị ngừng hoạt động sau khi form đã mở** phải bị từ chối sạch, không tạo hồ sơ một nửa. Test: Task 1 `RejectsInactiveClinic`.
- **Tài khoản đã có liên kết legacy** (`patientPortalAccess`) gọi thẳng API profile không được tạo hồ sơ mới. Test: Task 1 `RejectsLegacyLinkedAccount`.
- **Phiên hết hạn giữa lúc gửi form** trả `401` và đưa người dùng về đăng nhập, không hiện lỗi chung. Test: Task 1 `RejectsMissingSession`; Task 4 xử lý 401.

## File Structure

Backend:
- `src/DentalManagement.Application/Abstractions/Persistence/IPatientAccountRepository.cs` — thêm `FindFullNameAsync`.
- `src/DentalManagement.Infrastructure/Persistence/Repositories/MongoPatientAccountRepository.cs` — implement.
- `src/DentalManagement.Application/PatientPortal/PatientOnboarding.cs` — **mới**, use case tạo hồ sơ.
- `src/DentalManagement.Application/PatientPortal/PatientPortalService.cs` — `PortalProfile` thêm `VerificationStatus`.
- `src/DentalManagement.Application/DependencyInjection/ServiceCollectionExtensions.cs` — đăng ký service.
- `src/DentalManagement.Api/Endpoints/PatientPortalEndpoints.cs` — 2 endpoint mới + mở rộng account.
- `tests/DentalManagement.Application.Tests/PatientOnboardingTests.cs` — **mới**.
- `tests/DentalManagement.Application.Tests/PatientAccountAccessTests.cs`, `PatientCredentialsTests.cs` — fake cập nhật interface.

Frontend:
- `frontend/src/app/api/portal/profile/route.ts` — **mới**, proxy POST.
- `frontend/src/app/api/portal/[resource]/route.ts` — thêm `clinics`.
- `frontend/src/features/portal/PortalOnboarding.tsx` — **mới**.
- `frontend/src/app/portal/(dashboard)/dashboard/page.tsx` — dùng onboarding + badge.
- `frontend/src/features/portal/portal-types.ts` — `Profile.verificationStatus`.
- `frontend/src/services/patient-service.ts` — `verify`.
- `frontend/src/app/(dashboard)/patients/[id]/page.tsx` — nút xác minh.
- `frontend/src/features/portal/PortalAuthPage.tsx`, `frontend/src/app/portal/page.tsx` — copy.
- `frontend/tests/e2e/patient-login.spec.ts` — test onboarding.

Docs:
- `docs/PATIENT_PORTAL_MULTI_PROFILE.md`, `docs/GLOBAL_PATIENT_MODEL.md`, `docs/PATIENT_SOCIAL_SIGN_IN.md`, `README.md`, `docs/PRODUCTION_DEPLOYMENT.md`.

---

### Task 1: Backend onboarding service + account name lookup

**Files:**
- Create: `src/DentalManagement.Application/PatientPortal/PatientOnboarding.cs`
- Modify: `src/DentalManagement.Application/Abstractions/Persistence/IPatientAccountRepository.cs`
- Modify: `src/DentalManagement.Infrastructure/Persistence/Repositories/MongoPatientAccountRepository.cs`
- Modify: `src/DentalManagement.Application/DependencyInjection/ServiceCollectionExtensions.cs:53-57`
- Test: `tests/DentalManagement.Application.Tests/PatientOnboardingTests.cs` (new)
- Modify: `tests/DentalManagement.Application.Tests/PatientAccountAccessTests.cs:161-301`
- Modify: `tests/DentalManagement.Application.Tests/PatientCredentialsTests.cs:40-69`

**Interfaces:**
- Produces:
  - `Task<string?> IPatientAccountRepository.FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct)`
  - `sealed record CreatePortalProfileCommand(Guid ClinicId, string? FullName, string? PhoneNumber, DateOnly? DateOfBirth, bool Consent)`
  - `sealed class PatientOnboarding(PatientPortalAccess access, PortalProfileResolver profiles, IPatientAccountLinkRepository links, IPatientRepository patients, IClinicRepository clinics, ITransactionRunner transactions, IAuditRepository audit, IClock clock)` with `const string ConsentVersion = "portal-onboarding-v1"` and `Task<Result> CreateAsync(string? sessionToken, CreatePortalProfileCommand command, string? ip, CancellationToken ct)`.
  - Mã lỗi: `portal.unauthorized`, `portal.invalid_profile`, `portal.clinic_unavailable`, `portal.profile_exists`.

- [ ] **Step 1: Thêm `FindFullNameAsync` và `TryBeginOnboardingAsync` vào interface + implementation**

Interface (`IPatientAccountRepository.cs`, sau `FindSessionAsync`):

```csharp
Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct);
Task<bool> TryBeginOnboardingAsync(PatientAccountIdentity account, DateTimeOffset now, TimeSpan lease,
    CancellationToken ct);
```

Thêm field vào `PatientAccountDocument.cs`:

```csharp
[BsonElement("onboardingClaimAt")] public DateTime? OnboardingClaimAt { get; init; }
```

Mongo (`MongoPatientAccountRepository.cs`, sau `FindSessionAsync`):

```csharp
public async Task<string?> FindFullNameAsync(PatientAccountIdentity account, CancellationToken ct)
{
    var doc = await database.PatientAccounts.Find(doc => doc.SubjectHash == account.SubjectHash)
        .FirstOrDefaultAsync(ct);
    return string.IsNullOrWhiteSpace(doc?.FullName) ? null : doc.FullName;
}

public async Task<bool> TryBeginOnboardingAsync(PatientAccountIdentity account, DateTimeOffset now, TimeSpan lease,
    CancellationToken ct)
{
    var builders = Builders<PatientAccountDocument>.Filter;
    var filter = builders.Eq(doc => doc.SubjectHash, account.SubjectHash) &
                 (builders.Eq(doc => doc.OnboardingClaimAt, null) |
                  builders.Lt(doc => doc.OnboardingClaimAt, now.Subtract(lease).UtcDateTime));
    var update = Update.Set(doc => doc.OnboardingClaimAt, now.UtcDateTime);
    var result = sessions.Current is { } session
        ? await database.PatientAccounts.UpdateOneAsync(session, filter, update, cancellationToken: ct)
        : await database.PatientAccounts.UpdateOneAsync(filter, update, cancellationToken: ct);
    return result.ModifiedCount == 1;
}
```

Claim nằm trong cùng transaction với việc tạo hồ sơ: nếu transaction rollback thì claim cũng rollback; hai request đồng thời sẽ gây write-conflict trên cùng document tài khoản, request thua bị `WithTransactionAsync` thử lại và thấy claim còn hiệu lực nên trả `409`. Lease (5 phút) cho phép tạo lại nếu hồ sơ cũ đã bị nhân viên xoá; không khóa tài khoản vĩnh viễn.

Fake:
- `PatientAccountAccessTests.PortalFixture`: `FindFullNameAsync` trả `null`; `TryBeginOnboardingAsync` trả `Task.FromResult(true)`.
- `PatientCredentialsTests.Store`: `FindFullNameAsync` trả `FullName`; `TryBeginOnboardingAsync` trả `Task.FromResult(true)`.

- [ ] **Step 2: Viết test thất bại**

Tạo `tests/DentalManagement.Application.Tests/PatientOnboardingTests.cs` với các test dưới đây. Usings cần có: `System.Security.Cryptography`, `System.Text`, `DentalManagement.Application.Abstractions.Persistence`, `DentalManagement.Application.Abstractions.Services`, `DentalManagement.Application.PatientPortal`, `DentalManagement.Application.Tests.Fakes`, `DentalManagement.Domain.Auditing`, `DentalManagement.Domain.Clinics`, `DentalManagement.Domain.Patients`, `Xunit`.

Fixture `World` copy cấu trúc `PortalFixture` (`PatientAccountAccessTests.cs:161-301`) và bổ sung:
- `public FakePatientRepository Patients { get; } = new();`
- `public List<PatientAccountLink> LinkList => _accountLinks.Values.ToList();`
- `public List<AuditEntry> AuditEntries { get; } = [];` — `AppendAsync` thêm vào list.
- `public Dictionary<PatientAccountIdentity, PatientPortalIdentity> Links { get; } = [];` — giữ đúng tên và ngữ nghĩa legacy của `PortalFixture`; `FindLinkedAccountAsync` trả `Links.GetValueOrDefault(account)`.
- `private readonly Dictionary<string, DateTimeOffset> _onboardingClaims = [];` — `TryBeginOnboardingAsync` trả `false` nếu claim còn trong `lease`, ngược lại ghi claim mới và trả `true`; `public void ClaimOnboarding(PatientAccountIdentity account, DateTimeOffset at) => _onboardingClaims[account.SubjectHash] = at;`
- `public Task CreateLinkAsync(PatientAccountIdentity account, Guid patientId) => CreateAsync(new PatientAccountLink(Guid.NewGuid(), account.SubjectHash, account.Provider, patientId, ClinicId, PortalProfileRelationship.Self, null, null, UtcNow, null, null, null, null), CancellationToken.None);`
- `public Guid ClinicId` (id của clinic tạo trong constructor), `public PatientPortalIdentity Identity`.
- `public void DisableClinic() => _clinics[ClinicId].Deactivate();`
- `public async Task<PortalSession> StartSessionAsync(string email) => Assert.IsType<PortalSession>(await Portal.StartAccountSessionAsync(PatientIdentityProvider.Email, email, true, CancellationToken.None));`
- `public static PatientAccountIdentity Account(string email) => new(PatientIdentityProvider.Email, Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("email:" + email))));`

Wiring trong constructor (giữ đúng thứ tự tham số):

```csharp
var resolver = new PortalProfileResolver(this, this, this, Patients, this, this);
Portal = new PatientPortalAccess(this, this, resolver, Patients, this, this, this, this, this);
Onboarding = new PatientOnboarding(Portal, resolver, this, Patients, this, this, this, this, this, this);
```

Các test (dùng `private static readonly CancellationToken Ct = CancellationToken.None;`):

```csharp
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
    world.Links[World.Account("legacy@example.test")] = world.Identity;
    var session = await world.StartSessionAsync("legacy@example.test");
    var result = await world.Onboarding.CreateAsync(session.Token,
        new(world.ClinicId, "Bệnh nhân", "0901234567", null, true), null, Ct);
    Assert.Equal("portal.profile_exists", result.Error!.Code);
    Assert.Empty(world.Patients.Patients);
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
```

- [ ] **Step 3: Chạy test để thấy thất bại**

Run: `dotnet test tests/DentalManagement.Application.Tests/DentalManagement.Application.Tests.csproj --filter FullyQualifiedName~PatientOnboardingTests`
Expected: FAIL — `PatientOnboarding` chưa tồn tại (compile error).

- [ ] **Step 4: Implement `PatientOnboarding`**

Tạo file với đúng hành vi sau (giữ nguyên thứ tự kiểm tra):

```csharp
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Patients;

namespace DentalManagement.Application.PatientPortal;

public sealed record CreatePortalProfileCommand(
    Guid ClinicId, string? FullName, string? PhoneNumber, DateOnly? DateOfBirth, bool Consent);

public sealed class PatientOnboarding(
    PatientPortalAccess access, PortalProfileResolver profiles, IPatientAccountLinkRepository links,
    IPatientRepository patients, IClinicRepository clinics, ITransactionRunner transactions,
    IPatientAccountRepository accounts, IAuditRepository audit, IClock clock)
{
    public const string ConsentVersion = "portal-onboarding-v1";
    public static readonly TimeSpan OnboardingLease = TimeSpan.FromMinutes(5);

    public async Task<Result> CreateAsync(string? sessionToken, CreatePortalProfileCommand command,
        string? ip, CancellationToken ct)
    {
        var account = await access.AuthenticateAccountAsync(sessionToken, ct);
        if (account is null)
            return Result.Failure("portal.unauthorized", "Phiên tài khoản đã hết hạn. Vui lòng đăng nhập lại.");

        var fullName = command.FullName?.Trim();
        if (string.IsNullOrEmpty(fullName) || fullName.Length > 200)
            return Result.Failure("portal.invalid_profile", "Nhập họ tên từ 1 đến 200 ký tự.");
        if (MobilePhone.Normalize(command.PhoneNumber) is null)
            return Result.Failure("portal.invalid_profile", "Số điện thoại không hợp lệ.");
        if (command.DateOfBirth is { } dateOfBirth &&
            dateOfBirth > DateOnly.FromDateTime(clock.UtcNow.UtcDateTime))
            return Result.Failure("portal.invalid_profile", "Ngày sinh không được ở tương lai.");
        if (!command.Consent)
            return Result.Failure("portal.invalid_profile", "Bạn cần đồng ý lưu thông tin cá nhân để tạo hồ sơ.");
        if (await clinics.GetByIdAsync(command.ClinicId, ct) is not { IsActive: true })
            return Result.Failure("portal.clinic_unavailable", "Chi nhánh không tồn tại hoặc đã ngừng hoạt động.");

        try
        {
            var created = await transactions.ExecuteAsync(async token =>
            {
                // Dùng resolver để chặn cả liên kết legacy trong patientPortalAccess.
                if (await profiles.ResolveAccountAsync(account, null, token) is not
                    { Status: PortalAccessStatus.RecordRequired })
                    return false;

                var now = clock.UtcNow;
                // Claim chống double-submit; nằm trong transaction nên rollback nếu tạo hồ sơ lỗi.
                if (!await accounts.TryBeginOnboardingAsync(account, now, OnboardingLease, token))
                    return false;

                var patient = new Patient(Guid.NewGuid(), fullName, PatientSource.Portal,
                    PatientVerificationStatus.Pending);
                patient.UpdateContact(fullName, command.PhoneNumber, command.DateOfBirth);
                patient.AddClinic(command.ClinicId, null, null, now);
                await patients.AddAsync(patient, token);
                await links.CreateAsync(new PatientAccountLink(Guid.NewGuid(), account.SubjectHash,
                    account.Provider, patient.Id, command.ClinicId, PortalProfileRelationship.Self,
                    ConsentVersion, now, now, null, null, null, null), token);
                await audit.AppendAsync(new(Guid.NewGuid(), now, Guid.Empty, ip, "portal.profile_created",
                    "patient", patient.Id, null, null, null, command.ClinicId), token);
                return true;
            }, ct);

            return created
                ? Result.Success()
                : Result.Failure("portal.profile_exists", "Tài khoản đã có hồ sơ bệnh nhân.");
        }
        catch (DuplicateIdentityException)
        {
            return Result.Failure("portal.profile_exists", "Tài khoản đã có hồ sơ bệnh nhân.");
        }
    }
}
```

- [ ] **Step 5: Đăng ký DI**

Trong `ServiceCollectionExtensions.AddApplication`, cạnh các service portal:

```csharp
services.AddScoped<DentalManagement.Application.PatientPortal.PatientOnboarding>();
```

- [ ] **Step 6: Chạy test để thấy pass**

Run: `dotnet test tests/DentalManagement.Application.Tests/DentalManagement.Application.Tests.csproj --filter FullyQualifiedName~PatientOnboardingTests`
Expected: PASS toàn bộ 17 test case (11 Fact + 2 Theory × 3 dữ liệu).

- [ ] **Step 7: Chạy toàn bộ test Application**

Run: `dotnet test tests/DentalManagement.Application.Tests/DentalManagement.Application.Tests.csproj`
Expected: PASS, không test cũ nào hỏng.

---

### Task 2: API endpoints (clinics, profile) + verification status

**Files:**
- Modify: `src/DentalManagement.Api/Endpoints/PatientPortalEndpoints.cs`
- Modify: `src/DentalManagement.Application/PatientPortal/PatientPortalService.cs:12,28-34`

**Interfaces:**
- Consumes: `PatientOnboarding.CreateAsync`, `CreatePortalProfileCommand`, `IPatientAccountRepository.FindFullNameAsync`.
- Produces:
  - `GET /api/v1/portal/clinics` → `200 [{ id, name }]`.
  - `POST /api/v1/portal/auth/profile` body `{ clinicId, fullName, phoneNumber, dateOfBirth, consent }` → `204` / `400` / `401` / `409`.
  - `GET /api/v1/portal/auth/account` thêm `fullName`.
  - `GET /api/v1/portal/me` thêm `verificationStatus` (`"Pending"` / `"Verified"`).

- [ ] **Step 1: Thêm `VerificationStatus` vào `PortalProfile`**

`PatientPortalService.cs:12`:

```csharp
public sealed record PortalProfile(string FullName, string? PatientCode, string ClinicName, string VerificationStatus);
```

`ProfileAsync` trả `new(patient.FullName, patient.PatientCode, clinic.Name, patient.VerificationStatus.ToString())`.

- [ ] **Step 2: Mở rộng `/auth/account`**

Thêm tham số `IPatientAccountRepository accounts` và trả `FullName`:

```csharp
var account = await access.AuthenticateAccountAsync(SessionToken(context), ct);
if (account is null) return Results.Unauthorized();
var resolved = await resolver.ResolveAccountAsync(account, PatientId(context), ct);
return Results.Ok(new
{
    FullName = await accounts.FindFullNameAsync(account, ct),
    HasLinkedRecord = resolved.Status is PortalAccessStatus.Authenticated or PortalAccessStatus.ProfileRequired,
    ProfileRequired = resolved.Status == PortalAccessStatus.ProfileRequired,
    Profiles = resolved.Profiles ?? []
});
```

- [ ] **Step 3: Thêm `GET /clinics` (public)**

Đặt ngay sau `portal.MapPatientCredentials();`:

```csharp
portal.MapGet("/clinics", async (IClinicRepository clinics, HttpContext context, CancellationToken ct) =>
{
    context.Response.Headers.CacheControl = "no-store";
    var items = await clinics.GetAllAsync(true, ct);
    return Results.Ok(items.Select(clinic => new { clinic.Id, clinic.Name }));
});
```

- [ ] **Step 4: Thêm `POST /auth/profile`**

Đặt trước `var protectedPortal = portal.MapGroup("");` và sau endpoint `/auth/session`:

```csharp
portal.MapPost("/auth/profile", async (CreateProfileRequest request, PatientOnboarding onboarding,
    HttpContext context, CancellationToken ct) =>
{
    context.Response.Headers.CacheControl = "no-store";
    var result = await onboarding.CreateAsync(SessionToken(context),
        new CreatePortalProfileCommand(request.ClinicId, request.FullName, request.PhoneNumber,
            request.DateOfBirth, request.Consent),
        context.Connection.RemoteIpAddress?.ToString(), ct);
    if (result.IsSuccess) return Results.NoContent();
    var status = result.Error!.Code switch
    {
        "portal.unauthorized" => 401,
        "portal.profile_exists" => 409,
        _ => 400
    };
    return Results.Problem(statusCode: status, title: result.Error.Code, detail: result.Error.Message);
}).RequireRateLimiting("portal-access");
```

Thêm DTO cạnh `RedeemInvitation`:

```csharp
public sealed record CreateProfileRequest(Guid ClinicId, string? FullName, string? PhoneNumber,
    DateOnly? DateOfBirth, bool Consent);
```

- [ ] **Step 5: Build**

Run: `dotnet build DentalManagement.sln`
Expected: BUILD SUCCEEDED (0 error).

- [ ] **Step 6: Smoke test API thật**

Điều kiện: `docker compose up -d mongo mongo-rs-init redis` đang healthy; API chạy `dotnet run --project src/DentalManagement.Api --launch-profile http`. Nếu danh sách chi nhánh rỗng, dừng lại và báo người dùng (không tạo dữ liệu giả vào DB dev).

```bash
curl -s http://localhost:5260/api/v1/portal/clinics
# → 200, JSON array [{ "id": "...", "name": "..." }]

RESPONSE=$(curl -s -X POST http://localhost:5260/api/v1/portal/auth/email/register \
  -H 'Content-Type: application/json' \
  -d "{\"fullName\":\"Smoke Test\",\"email\":\"smoke-$RANDOM@example.test\",\"password\":\"long-password\",\"confirmPassword\":\"long-password\"}")
SESSION=$(node -e "console.log(JSON.parse(process.argv[1]).token)" "$RESPONSE")
CLINIC_ID=$(curl -s http://localhost:5260/api/v1/portal/clinics | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s)[0].id))")

curl -i -X POST http://localhost:5260/api/v1/portal/auth/profile \
  -H "Authorization: Portal $SESSION" -H 'Content-Type: application/json' \
  -d "{\"clinicId\":\"$CLINIC_ID\",\"fullName\":\"Smoke Test\",\"phoneNumber\":\"0901234567\",\"dateOfBirth\":\"1990-01-01\",\"consent\":true}"
# → HTTP/1.1 204

curl -s http://localhost:5260/api/v1/portal/auth/account -H "Authorization: Portal $SESSION"
# → { "fullName": "Smoke Test", "hasLinkedRecord": true, ... }

curl -s http://localhost:5260/api/v1/portal/me -H "Authorization: Portal $SESSION"
# → { "fullName": "Smoke Test", "patientCode": null, "clinicName": "...", "verificationStatus": "Pending" }
```

Expected: đúng 4 kết quả trên. Dừng API sau khi kiểm tra.

---

### Task 3: Frontend proxy routes

**Files:**
- Create: `frontend/src/app/api/portal/profile/route.ts`
- Modify: `frontend/src/app/api/portal/[resource]/route.ts:5-11`

**Interfaces:**
- Produces: `GET /api/portal/clinics` (proxy) và `POST /api/portal/profile` (proxy, same-origin + cookie bắt buộc).

- [ ] **Step 1: Đọc tài liệu Next.js**

Run: `sed -n '1,120p' frontend/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`
Expected: xác nhận cú pháp `export async function POST(request: NextRequest)` còn đúng; ghi chú nếu API đổi.

- [ ] **Step 2: Thêm `clinics` vào proxy hiện có**

Trong map `queryParams` (`[resource]/route.ts`), thêm dòng:

```ts
["clinics", []],
```

- [ ] **Step 3: Tạo route `profile`**

`frontend/src/app/api/portal/profile/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, sameOrigin, writePortalCookie } from "@/lib/portal-server";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const token = request.cookies.get(PORTAL_COOKIE)?.value;
  if (!token) return portalProblem(401, "Phiên cổng bệnh nhân đã hết hiệu lực.");
  const body = await request.json().catch(() => null);
  if (typeof body?.clinicId !== "string" || !GUID.test(body.clinicId) ||
      typeof body.fullName !== "string" || body.fullName.trim().length === 0 || body.fullName.length > 200 ||
      typeof body.phoneNumber !== "string" || body.phoneNumber.length > 40 ||
      (body.dateOfBirth != null && (typeof body.dateOfBirth !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth))) ||
      body.consent !== true) {
    return portalProblem(400, "Kiểm tra họ tên, số điện thoại, ngày sinh và đồng ý điều khoản.");
  }
  try {
    const upstream = await portalBackend("auth/profile", {
      method: "POST",
      headers: { Authorization: `Portal ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        clinicId: body.clinicId,
        fullName: body.fullName.trim(),
        phoneNumber: body.phoneNumber.trim(),
        dateOfBirth: body.dateOfBirth ?? null,
        consent: true
      })
    });
    const response = portalResponse(upstream);
    if (upstream.status === 401) writePortalCookie(response, "", new Date(0));
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}
```

- [ ] **Step 4: Typecheck + lint**

Run: `npm.cmd --prefix frontend run typecheck`
Expected: PASS.
Run: `npm.cmd --prefix frontend run lint`
Expected: PASS.

---

### Task 4: Onboarding UI, dashboard badge, copy, E2E

**Files:**
- Create: `frontend/src/features/portal/PortalOnboarding.tsx`
- Modify: `frontend/src/app/portal/(dashboard)/dashboard/page.tsx`
- Modify: `frontend/src/features/portal/portal-types.ts:1`
- Modify: `frontend/src/features/portal/PortalAuthPage.tsx:26-28`
- Modify: `frontend/src/app/portal/page.tsx:11-15`
- Test: `frontend/tests/e2e/patient-login.spec.ts`

**Interfaces:**
- Consumes: `GET /api/portal/clinics`, `POST /api/portal/profile`, `account.fullName`.
- Produces: `export function PortalOnboarding({ fullName, onCreated }: { fullName: string | null; onCreated: () => void })`.

- [ ] **Step 1: Đọc tài liệu Next.js**

Run: `sed -n '1,160p' frontend/node_modules/next/dist/docs/01-app/02-guides/forms.md`
Expected: xác nhận pattern client component + `onSubmit` + `fetch` route handler vẫn đúng.

- [ ] **Step 2: Cập nhật type `Profile`**

`portal-types.ts`:

```ts
export type Profile = { fullName: string; patientCode: string | null; clinicName: string; verificationStatus: "Pending" | "Verified" };
```

- [ ] **Step 3: Tạo `PortalOnboarding`**

Props `{ fullName: string | null; onCreated: () => void }`. Hành vi chính xác:
- Tải chi nhánh bằng `requestPortal<{ id: string; name: string }[]>("clinics")`; lỗi tải → `role="alert"` + nút "Thử lại" gọi lại.
- Nếu đúng 1 chi nhánh: hiển thị tên trong `<p>` và gửi ngầm id; không render `<select>`. Nếu nhiều: `<select>` bắt buộc, mặc định `""` ("Chọn chi nhánh").
- Field: `Họ và tên` (mặc định `fullName ?? ""`, required, maxLength 200), `Số điện thoại` (required, maxLength 40, pattern `^\+?[0-9 .()\-]{8,40}$`), `Ngày sinh (không bắt buộc)` (`type="date"`), checkbox `Tôi đồng ý để phòng khám lưu thông tin cá nhân nhằm tạo hồ sơ và liên hệ về lịch hẹn.` (required).
- Client validation trước khi gửi: tên trim 1–200; ngày sinh nếu có không được lớn hơn hôm nay; consent checked. Lỗi hiện trong `<p id="onboarding-error" role="alert">` và input lỗi có `aria-invalid` + `aria-describedby="onboarding-error"`.
- Submit: `requestPortal<void>("profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clinicId, fullName, phoneNumber, dateOfBirth: dateOfBirth || null, consent: true }) })`.
- Trong lúc gửi: `aria-busy`, nút disabled với text `Đang tạo hồ sơ…`.
- Lỗi `PortalError` status 401 → `window.location.replace(portalAuthPath("login", "/portal/dashboard"))`.
- Lỗi 409 → thông báo `Tài khoản đã có hồ sơ. Tải lại trang để tiếp tục.` kèm link `/portal/account`.
- Lỗi khác → hiển thị `error.message`.
- Thành công → gọi `onCreated()`.
- Copy cố định:
  - `<h1>`: `Tạo hồ sơ tại phòng khám`
  - Mô tả: `Tài khoản của bạn đã sẵn sàng. Chọn chi nhánh và nhập số điện thoại để tạo hồ sơ. Phòng khám sẽ xác minh khi bạn đến lần đầu.`
  - Nút: `Tạo hồ sơ và vào sổ khám`
  - Ghi chú dưới nút: `Phòng khám sẽ cấp mã bệnh nhân sau khi xác minh. Bạn có thể đặt lịch ngay bây giờ.`
  - Link phụ: `Đã có hồ sơ tại phòng khám? Liên kết bằng mã` → `/portal/account`
- Dùng `ui-field`, `ui-button-primary`, và khung `rounded-3xl border border-slate-200 bg-white p-6 sm:p-8` giống dashboard hiện tại.

- [ ] **Step 4: Cập nhật dashboard**

Trong `dashboard/page.tsx`:
- `usePortalData<{ hasLinkedRecord: boolean; fullName: string | null }>("account", attempt)`.
- Thay block `if (!account.data.hasLinkedRecord)` bằng:

```tsx
if (!account.data.hasLinkedRecord) {
  return <PortalOnboarding fullName={account.data.fullName} onCreated={() => setAttempt((count) => count + 1)} />;
}
```

- Xoá import `PortalCodeForm` và `Link` nếu không còn dùng trong file.
- Trong `LinkedPortal`, ngay dưới dòng mã bệnh nhân, thêm:

```tsx
{profile.data.verificationStatus === "Pending" && (
  <p className="mt-3 inline-flex rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
    Chưa xác minh · phòng khám sẽ xác minh khi bạn đến
  </p>
)}
```

- [ ] **Step 5: Cập nhật copy đăng ký và landing**

- `PortalAuthPage.tsx` dòng 27: thay bằng `"Tạo tài khoản bằng email hoặc tiếp tục với Google. Sau khi đăng ký, bạn tạo hồ sơ tại chi nhánh và có thể đặt lịch ngay."`
- `/portal/page.tsx` bước 2: `{ title: "Tạo hồ sơ tại chi nhánh", detail: "Chọn chi nhánh, nhập số điện thoại và ngày sinh. Phòng khám xác minh khi bạn đến lần đầu." }`

- [ ] **Step 6: Viết E2E test**

Thêm vào `frontend/tests/e2e/patient-login.spec.ts`:

```ts
test("Bệnh nhân tự tạo hồ sơ rồi thấy badge chưa xác minh", async ({ page, context, baseURL }) => {
  await googleUnavailable(page);
  await context.addCookies([{ name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }]);
  let linked = false;
  let profileBody: Record<string, unknown> | undefined;
  await page.route("**/api/portal/account", route => route.fulfill({
    json: { hasLinkedRecord: linked, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" }
  }));
  await page.route("**/api/portal/clinics", route => route.fulfill({
    json: [{ id: "11111111-1111-1111-1111-111111111111", name: "Nha khoa Trung tâm" }]
  }));
  await page.route("**/api/portal/profile", route => {
    profileBody = route.request().postDataJSON();
    linked = true;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/portal/me", route => route.fulfill({
    json: { fullName: "Bệnh nhân thử nghiệm", patientCode: null,
      clinicName: "Nha khoa Trung tâm", verificationStatus: "Pending" }
  }));
  await page.route("**/api/portal/doctors", route => route.fulfill({ json: [] }));
  await page.route("**/api/portal/appointments?*", route => route.fulfill({
    json: { items: [], page: 1, pageSize: 20, totalCount: 0 }
  }));
  await page.route("**/api/portal/prescriptions?*", route => route.fulfill({
    json: { items: [], page: 1, pageSize: 20, totalCount: 0 }
  }));

  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/portal/dashboard");
  await expect(page.getByRole("heading", { name: "Tạo hồ sơ tại phòng khám" })).toBeVisible();
  await expect(page.getByLabel("Họ và tên")).toHaveValue("Bệnh nhân thử nghiệm");
  await page.getByLabel("Số điện thoại").fill("0901234567");
  await page.getByLabel(/đồng ý để phòng khám lưu thông tin/i).check();

  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.getByRole("button", { name: "Tạo hồ sơ và vào sổ khám" }).click();

  await expect.poll(() => profileBody).toBeTruthy();
  expect(profileBody).toMatchObject({
    clinicId: "11111111-1111-1111-1111-111111111111",
    fullName: "Bệnh nhân thử nghiệm",
    phoneNumber: "0901234567",
    consent: true
  });
  await expect(page.getByText(/Chưa xác minh/)).toBeVisible();
});
```

- [ ] **Step 7: Chạy kiểm tra frontend**

Run: `npm.cmd --prefix frontend run typecheck`
Expected: PASS.
Run: `npm.cmd --prefix frontend run lint`
Expected: PASS.
Run (cần `npm.cmd --prefix frontend run dev` đang chạy):
`cd frontend && npx playwright test tests/e2e/patient-login.spec.ts`
Expected: tất cả test PASS, gồm test mới.

---

### Task 5: Nút xác minh hồ sơ cho nhân viên

**Files:**
- Modify: `frontend/src/services/patient-service.ts`
- Modify: `frontend/src/app/(dashboard)/patients/[id]/page.tsx`
- Modify: `frontend/src/app/(dashboard)/patients/page.tsx:222-225`

**Interfaces:**
- Produces: `patientService.verify(id: string): Promise<PatientDetail>` gọi `POST /api/v1/patients/{id}/verify`.

- [ ] **Step 1: Thêm service**

Trong `patient-service.ts`, sau `update`:

```ts
verify: (id: string) =>
  apiClient.post<PatientDetail, undefined>(`/api/v1/patients/${id}/verify`),
```

- [ ] **Step 2: Thêm state và handler**

Trong `PatientDetailPage`:
- `const [isVerifying, setIsVerifying] = useState(false);`
- Handler đặt cạnh `handleToggleUnmask`:

```tsx
const verifyPatient = async () => {
  if (!patient || isVerifying) return;
  if (!window.confirm("Xác minh hồ sơ và cấp mã bệnh nhân?")) return;
  setIsVerifying(true);
  try {
    setPatient(await patientService.verify(patient.id));
    showToast("Đã xác minh hồ sơ và cấp mã bệnh nhân.", "success");
  } catch (err: unknown) {
    showToast(err instanceof Error ? err.message : "Không thể xác minh hồ sơ.", "error");
  } finally {
    setIsVerifying(false);
  }
};
```

- [ ] **Step 3: Thêm nút vào header**

Trong khối `Quick Header Actions` (trước nút "Sửa thông tin"), chỉ render khi `patient.verificationStatus === "Pending" && hasPermission("patients.verify")`:

```tsx
<button
  type="button"
  onClick={verifyPatient}
  disabled={isVerifying}
  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius)] bg-[var(--color-primary)] text-[var(--color-primary-contrast)] text-[var(--text-sm)] font-medium hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
>
  <ShieldCheck className="w-4 h-4" />
  <span>{isVerifying ? "Đang xác minh…" : "Xác minh hồ sơ"}</span>
</button>
```

- [ ] **Step 4: Bỏ mã bệnh nhân giả ở danh sách**

Trong `frontend/src/app/(dashboard)/patients/page.tsx`, cột `patientCode` không còn tự sinh mã từ id:

```tsx
<span className="font-mono text-[var(--text-xs)] font-bold tabular-nums text-[var(--color-primary)]">
  {p.patientCode || <span className="font-sans font-medium text-[var(--color-text-muted)]">Chưa cấp mã</span>}
</span>
```

Lý do: hồ sơ `Pending` không có mã; tự sinh `BN-xxxxxx` khiến nhân viên tưởng đã cấp mã. Badge "Chờ xác minh" đã có ở trang chi tiết; danh sách chỉ cần hiển thị đúng trạng thái mã.

- [ ] **Step 5: Typecheck + lint**

Run: `npm.cmd --prefix frontend run typecheck`
Expected: PASS.
Run: `npm.cmd --prefix frontend run lint`
Expected: PASS.

- [ ] **Step 6: Kiểm tra thủ công**

Chạy API + frontend, đăng nhập `admin@clinic.vn` / `Password123!`, mở một hồ sơ `Pending` (tạo từ smoke test Task 2 nếu còn), bấm **Xác minh hồ sơ**, xác nhận:
- Dialog xác nhận hiện ra.
- Sau khi đồng ý, badge đổi từ "Chờ xác minh" sang "Đã xác minh" và mã `BN-xxxxxx` xuất hiện.
- Bấm lại không còn nút (hoặc API idempotent không đổi mã).

---

### Task 6: Tài liệu + xác minh toàn bộ

**Files:**
- Modify: `docs/PATIENT_PORTAL_MULTI_PROFILE.md`
- Modify: `docs/GLOBAL_PATIENT_MODEL.md`
- Modify: `docs/PATIENT_SOCIAL_SIGN_IN.md`
- Modify: `README.md:528-539`
- Modify: `docs/PRODUCTION_DEPLOYMENT.md:33`

- [ ] **Step 1: Cập nhật `PATIENT_PORTAL_MULTI_PROFILE.md`**

Thêm mục `### Tự tạo hồ sơ (đã triển khai)` sau phần mô hình dữ liệu:
- Tài khoản chưa có liên kết thấy form tại `/portal/dashboard`.
- `POST /api/v1/portal/auth/profile` tạo `Patient` `Portal/Pending` + membership + link `Self` + consent `portal-onboarding-v1` trong một transaction.
- Nhân viên xác minh qua `POST /api/v1/patients/{id}/verify` để sinh mã.
- Không auto-link hồ sơ cũ; mã kích hoạt vẫn dùng.

Trong `## Còn lại cho giai đoạn sau`, bỏ dòng 62 và sửa dòng 65 thành:
`- Merge hồ sơ trùng; UI chuyển đổi nhiều hồ sơ và thu hồi từng liên kết.`

- [ ] **Step 2: Cập nhật `GLOBAL_PATIENT_MODEL.md`**

- Mục `### Portal tạo hồ sơ (Phase 3)`: thêm dòng đầu `Đã triển khai: POST /api/v1/portal/auth/profile tạo hồ sơ Pending, nhân viên xác minh để sinh mã.`
- Bảng roadmap dòng 124: đổi trạng thái Phase 3 thành `Đã triển khai` (giữ merge ở giai đoạn sau).

- [ ] **Step 3: Cập nhật `PATIENT_SOCIAL_SIGN_IN.md`**

Sửa câu đầu: `Tài khoản mới có thể tự tạo hồ sơ Pending ngay sau khi đăng nhập; mã kích hoạt chỉ còn dùng để mở hồ sơ đã có tại phòng khám.`

- [ ] **Step 4: Cập nhật `README.md`**

- Dòng 528: `Có luồng tự tạo hồ sơ, kích hoạt, Google và OTP`.
- Mục `## Cổng bệnh nhân`: thêm bước 0 trước bước 1:
  `0. Bệnh nhân đăng ký tại /portal/register, sau đó tạo hồ sơ tại chi nhánh (chọn chi nhánh, SĐT, ngày sinh, đồng ý lưu thông tin) và dùng cổng ngay. Hồ sơ ở trạng thái Chờ xác minh, chưa có mã.`
- Bước 3 hiện có: thêm câu `Nhân viên bấm Xác minh hồ sơ trên trang bệnh nhân để cấp mã.`

- [ ] **Step 5: Cập nhật `docs/PRODUCTION_DEPLOYMENT.md`**

Trong dòng 33, thêm sau bước cấp mã thử nghiệm:
`Đăng ký một tài khoản mới, tạo hồ sơ Pending, đặt lịch; sau đó nhân viên xác minh và kiểm tra mã BN xuất hiện.`

- [ ] **Step 6: Chạy toàn bộ kiểm thử**

```bash
dotnet test
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run lint
```

Expected: tất cả PASS. Nếu Playwright khả dụng và dev server đang chạy:
```bash
cd frontend && npx playwright test
```
Expected: PASS.

- [ ] **Step 7: Rà soát diff**

Run: `git status --short && git diff --stat`
Expected: chỉ các file trong kế hoạch thay đổi; `docs/superpowers/specs/...` và plan đã có. Không có file `.env`, `infra/mongo/keyfile` trong diff.

- [ ] **Step 8: Commit (chỉ sau khi người dùng đồng ý)**

```bash
git add src tests frontend docs README.md
git commit -m "feat: cho phép bệnh nhân tự tạo hồ sơ trên cổng"
```

Nếu người dùng chưa đồng ý commit, dừng ở Step 7 và báo kết quả.

---

## Ghi chú triển khai

- Kiểm tra liên kết trong `PatientOnboarding` dùng `PortalProfileResolver.ResolveAccountAsync` thay vì chỉ `links.GetByAccountAsync` như design, để chặn cả liên kết legacy trong `patientPortalAccess`. Hành vi người dùng không đổi; đây là kiểm tra chặt hơn.
- Hồ sơ tự tạo vẫn đặt lịch được vì `AddClinic` tạo membership; `CreateAppointmentHandler` chỉ kiểm tra `patients.GetByIdAsync(clinicId, patientId)`.
- Không thêm unique index mới; double-submit đồng thời hiếm vẫn có thể tạo 2 hồ sơ, xử lý bằng merge ở giai đoạn sau (đã ghi trong design §8.4).
- Không đụng `/portal/activate`, `/portal/account`, luồng mã kích hoạt, OTP hay Google.
