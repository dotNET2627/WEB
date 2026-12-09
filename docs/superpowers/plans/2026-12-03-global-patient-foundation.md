# Global Patient Foundation — Kế hoạch triển khai Phase 1

> **Dành cho người thực thi:** dùng skill `executing-plans` khi bắt đầu. Không mở rộng sang Phase 2–5.
> **Repo policy:** chỉ commit/push khi người dùng đồng ý. Các bước commit dưới đây là gợi ý.

**Mục tiêu:** chuyển `Patient` thành định danh toàn chuỗi, thêm membership theo chi nhánh, giữ nguyên dữ liệu vận hành `clinicId + patientId`, và không phá portal hiện tại.

**Kiến trúc:** `Patient` global + `clinics[]` embed trong document. Mọi truy vấn staff vẫn lọc qua `IPatientRepository` với `clinicId`. Mã bệnh nhân toàn chuỗi sinh bằng counter. Migration expand/contract, Phase 1 chỉ expand.

**Tech stack:** .NET 10, MongoDB.Driver 3.14.1, xUnit, Next.js hiện tại.

**Spec:** `docs/GLOBAL_PATIENT_MODEL.md`

---

## Chiến lược biên dịch

Tasks 1–3 dùng một lớp tương thích tạm thời để solution luôn build:

- Constructor cũ `Patient(id, clinicId, fullName, patientCode)`.
- Property tạm `Patient.ClinicId`.
- Method tạm `IPatientRepository.PatientCodeExistsAsync(clinicId, code)`.

Task 4 xóa toàn bộ lớp tạm này. Không được để chúng sang Phase 2.

---

## Task 1: Domain — Patient toàn hệ thống

**Files:**
- Create: `src/DentalManagement.Domain/Patients/PatientEnums.cs`
- Create: `src/DentalManagement.Domain/Patients/PatientClinicMembership.cs`
- Modify: `src/DentalManagement.Domain/Patients/Patient.cs`
- Create: `tests/DentalManagement.Domain.Tests/PatientGlobalIdentityTests.cs`

**Bước 1 — Viết test thất bại**

Tạo `PatientGlobalIdentityTests.cs`:

```csharp
using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Domain.Tests;

public sealed class PatientGlobalIdentityTests
{
    [Fact]
    public void AddClinic_IsIdempotent()
    {
        var patient = new Patient(Guid.NewGuid(), "Nguyễn Văn A",
            PatientSource.Staff, PatientVerificationStatus.Verified, "BN-000001");
        var clinicId = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;

        Assert.True(patient.AddClinic(clinicId, "BN001", null, now));
        Assert.False(patient.AddClinic(clinicId, null, null, now));
        Assert.Single(patient.Clinics);
        Assert.True(patient.HasClinic(clinicId));
    }

    [Fact]
    public void Verify_PendingPatient_AssignsCodeOnce()
    {
        var patient = new Patient(Guid.NewGuid(), "Trần Thị B",
            PatientSource.Portal, PatientVerificationStatus.Pending);
        var staffId = Guid.NewGuid();

        Assert.True(patient.Verify(staffId, "BN-000002", DateTimeOffset.UtcNow));
        Assert.Equal(PatientVerificationStatus.Verified, patient.VerificationStatus);
        Assert.Equal("BN-000002", patient.PatientCode);
        Assert.Equal(staffId, patient.VerifiedBy);

        Assert.False(patient.Verify(Guid.NewGuid(), "BN-000003", DateTimeOffset.UtcNow));
        Assert.Equal("BN-000002", patient.PatientCode);
    }

    [Fact]
    public void PendingPatient_CannotHaveCode()
    {
        Assert.Throws<ArgumentException>(() => new Patient(
            Guid.NewGuid(), "Lê Văn C", PatientSource.Portal,
            PatientVerificationStatus.Pending, "BN-000003"));
    }
}
```

**Bước 2 — Chạy test, xác nhận fail**

```bash
dotnet test tests/DentalManagement.Domain.Tests --filter PatientGlobalIdentityTests
```

**Bước 3 — Implement**

`PatientEnums.cs`:

```csharp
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
```

`PatientClinicMembership.cs`:

```csharp
namespace DentalManagement.Domain.Patients;

/// <summary>Một chi nhánh đã tiếp nhận bệnh nhân. Bệnh nhân là định danh toàn chuỗi.</summary>
public sealed record PatientClinicMembership(
    Guid ClinicId,
    string? LegacyPatientCode,
    DateOnly? FirstVisitAt,
    DateTimeOffset AddedAt);
```

`Patient.cs`:

- Thêm `using System.Text.Json.Serialization;` không cần vì enum đã có attribute.
- Thay constructor chính:

```csharp
public Patient(
    Guid id,
    string fullName,
    PatientSource source,
    PatientVerificationStatus verificationStatus,
    string? patientCode = null,
    DateTimeOffset? verifiedAt = null,
    Guid? verifiedBy = null)
    : base(id)
{
    if (string.IsNullOrWhiteSpace(fullName))
        throw new ArgumentException("Patient full name is required.", nameof(fullName));

    if (verificationStatus == PatientVerificationStatus.Verified &&
        string.IsNullOrWhiteSpace(patientCode))
        throw new ArgumentException(
            "Verified patient requires a patient code.", nameof(patientCode));

    if (verificationStatus == PatientVerificationStatus.Pending &&
        !string.IsNullOrWhiteSpace(patientCode))
        throw new ArgumentException(
            "Pending patient cannot have a patient code.", nameof(patientCode));

    FullName = fullName.Trim();
    Source = source;
    VerificationStatus = verificationStatus;
    PatientCode = string.IsNullOrWhiteSpace(patientCode) ? null : patientCode.Trim();
    VerifiedAt = verifiedAt;
    VerifiedBy = verifiedBy;
}
```

- Giữ constructor tương thích tạm thời:

```csharp
// Tạm thời cho các call site cũ; Task 4 xóa.
public Patient(Guid id, Guid clinicId, string fullName, string? patientCode = null)
    : this(id, fullName, PatientSource.Staff,
        string.IsNullOrWhiteSpace(patientCode)
            ? PatientVerificationStatus.Pending
            : PatientVerificationStatus.Verified,
        patientCode)
{
    AddClinic(clinicId, patientCode, null, DateTimeOffset.UtcNow);
}
```

- Thêm property và method:

```csharp
public PatientSource Source { get; private set; }
public PatientVerificationStatus VerificationStatus { get; private set; }
public DateTimeOffset? VerifiedAt { get; private set; }
public Guid? VerifiedBy { get; private set; }

// Tạm thời; Task 4 xóa.
public Guid ClinicId => _clinics.FirstOrDefault()?.ClinicId ?? Guid.Empty;

public IReadOnlyCollection<PatientClinicMembership> Clinics => _clinics.AsReadOnly();

public bool AddClinic(Guid clinicId, string? legacyPatientCode,
    DateOnly? firstVisitAt, DateTimeOffset addedAt)
{
    if (clinicId == Guid.Empty)
        throw new ArgumentException("Clinic is required.", nameof(clinicId));

    if (_clinics.Any(clinic => clinic.ClinicId == clinicId))
        return false;

    _clinics.Add(new PatientClinicMembership(
        clinicId,
        string.IsNullOrWhiteSpace(legacyPatientCode) ? null : legacyPatientCode.Trim(),
        firstVisitAt,
        addedAt));
    Touch();
    return true;
}

public bool HasClinic(Guid clinicId) =>
    _clinics.Any(clinic => clinic.ClinicId == clinicId);

public bool RemoveClinic(Guid clinicId)
{
    var index = _clinics.FindIndex(clinic => clinic.ClinicId == clinicId);
    if (index < 0) return false;

    _clinics.RemoveAt(index);
    Touch();
    return true;
}

public bool Verify(Guid staffId, string patientCode, DateTimeOffset now)
{
    if (VerificationStatus == PatientVerificationStatus.Verified)
        return false;

    if (string.IsNullOrWhiteSpace(patientCode))
        throw new ArgumentException("Patient code is required.", nameof(patientCode));

    VerificationStatus = PatientVerificationStatus.Verified;
    PatientCode = patientCode.Trim();
    VerifiedAt = now;
    VerifiedBy = staffId;
    Touch();
    return true;
}
```

- Giữ `UpdateProfile` cũ tạm thời; Task 4 đổi service sang `UpdateContact` và xóa method này.

**Bước 4 — Chạy test**

```bash
dotnet test tests/DentalManagement.Domain.Tests
dotnet build
```

**Commit gợi ý:** `feat(patients): add global identity and clinic membership to domain`

---

## Task 2: Sinh mã bệnh nhân toàn chuỗi

**Files:**
- Create: `src/DentalManagement.Application/Abstractions/Services/IPatientCodeGenerator.cs`
- Create: `src/DentalManagement.Infrastructure/Persistence/Repositories/MongoPatientCodeGenerator.cs`
- Modify: `src/DentalManagement.Infrastructure/Persistence/CollectionNames.cs`
- Modify: `src/DentalManagement.Infrastructure/DependencyInjection/ServiceCollectionExtensions.cs`

**Bước 1 — Interface**

```csharp
namespace DentalManagement.Application.Abstractions.Services;

public interface IPatientCodeGenerator
{
    Task<string> NextAsync(CancellationToken cancellationToken);
}
```

**Bước 2 — Implement MongoDB counter**

```csharp
using DentalManagement.Application.Abstractions.Services;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Repositories;

public sealed class MongoPatientCodeGenerator(MongoDatabaseContext context)
    : IPatientCodeGenerator
{
    public async Task<string> NextAsync(CancellationToken cancellationToken)
    {
        var counters = context.GetCollection<BsonDocument>(CollectionNames.Counters);
        var filter = Builders<BsonDocument>.Filter.Eq("_id", "patientCode");
        var update = Builders<BsonDocument>.Update.Inc("seq", 1);
        var options = new FindOneAndUpdateOptions<BsonDocument>
        {
            IsUpsert = true,
            ReturnDocument = ReturnDocument.After
        };

        BsonDocument? document = null;
        for (var attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                document = await counters.FindOneAndUpdateAsync(
                    filter, update, options, cancellationToken);
                break;
            }
            catch (MongoCommandException exception)
                when (exception.Code == 11000 && attempt == 0)
            {
                // Hai instance upsert cùng lúc: lần sau đã có document.
            }
        }

        var sequence = document is not null && document.TryGetValue("seq", out var value)
            ? value.ToInt64()
            : throw new InvalidOperationException("Không sinh được mã bệnh nhân.");
        return $"BN-{sequence:D6}";
    }
}
```

Thêm vào `CollectionNames`:

```csharp
public const string Counters = "counters";
```

Đăng ký trong `ServiceCollectionExtensions` (Infrastructure):

```csharp
services.AddSingleton<IPatientCodeGenerator, MongoPatientCodeGenerator>();
```

**Bước 3 — Build**

```bash
dotnet build
```

**Commit gợi ý:** `feat(patients): add atomic global patient code generator`

---

## Task 3: Persistence — document, mapper, repository

**Files:**
- Modify: `src/DentalManagement.Infrastructure/Persistence/Documents/PatientDocument.cs`
- Modify: `src/DentalManagement.Infrastructure/Persistence/Mappings/PatientDocumentMapper.cs`
- Modify: `src/DentalManagement.Application/Abstractions/Persistence/IPatientRepository.cs`
- Modify: `src/DentalManagement.Infrastructure/Persistence/Repositories/MongoPatientRepository.cs`
- Modify: `tests/DentalManagement.Application.Tests/Fakes/FakePatientRepository.cs`
- Modify: `tests/DentalManagement.Application.Tests/Patients/PatientServiceMedicalHistoryTests.cs`
- Modify: `tests/DentalManagement.Application.Tests/Patients/UpdateToothConditionTests.cs`
- Modify: `tests/DentalManagement.Application.Tests/MedicalImages/MedicalImageServiceTests.cs`
- Modify: `tests/DentalManagement.Application.Tests/PatientAccountAccessTests.cs`
- Create: `tests/DentalManagement.Infrastructure.Tests/PatientMappingTests.cs`

**Bước 1 — Document**

`PatientDocument`:

```csharp
using DentalManagement.Domain.Patients;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;

namespace DentalManagement.Infrastructure.Persistence.Documents;

public sealed class PatientDocument : MongoDocument
{
    [BsonElement("isDeleted")]
    public bool IsDeleted { get; init; }

    /// <summary>Legacy. Chỉ dùng để rollback; contract phase sẽ xóa.</summary>
    [BsonElement("clinicId"), BsonIgnoreIfDefault]
    public Guid? ClinicId { get; init; }

    [BsonElement("patientCode")]
    public string? PatientCode { get; init; }

    [BsonElement("fullName")]
    public string FullName { get; init; } = string.Empty;

    [BsonElement("phoneNumber")]
    public string? PhoneNumber { get; init; }

    [BsonElement("phoneNormalized")]
    public string? PhoneNormalized { get; init; }

    [BsonElement("dateOfBirth")]
    public DateOnly? DateOfBirth { get; init; }

    [BsonElement("source"), BsonRepresentation(BsonType.String)]
    public PatientSource Source { get; init; }

    [BsonElement("verificationStatus"), BsonRepresentation(BsonType.String)]
    public PatientVerificationStatus VerificationStatus { get; init; }

    [BsonElement("verifiedAt")]
    public DateTimeOffset? VerifiedAt { get; init; }

    [BsonElement("verifiedBy")]
    public Guid? VerifiedBy { get; init; }

    [BsonElement("clinics")]
    public IReadOnlyCollection<PatientClinicMembershipDocument> Clinics { get; init; } = [];

    [BsonElement("medicalHistory")]
    public IReadOnlyCollection<MedicalHistoryDocument> MedicalHistory { get; init; } = [];

    [BsonElement("teeth")]
    public IReadOnlyCollection<ToothConditionDocument> Teeth { get; init; } = [];
}

public sealed record PatientClinicMembershipDocument(
    [property: BsonElement("clinicId")] Guid ClinicId,
    [property: BsonElement("legacyPatientCode")] string? LegacyPatientCode,
    [property: BsonElement("firstVisitAt")] DateOnly? FirstVisitAt,
    [property: BsonElement("addedAt")] DateTimeOffset AddedAt);
```

**Bước 2 — Mapper**

`ToDocument` thêm:

```csharp
ClinicId = patient.Clinics.FirstOrDefault()?.ClinicId, // legacy rollback
PatientCode = patient.PatientCode,
PhoneNormalized = MobilePhone.Normalize(patient.PhoneNumber),
Source = patient.Source,
VerificationStatus = patient.VerificationStatus,
VerifiedAt = patient.VerifiedAt,
VerifiedBy = patient.VerifiedBy,
Clinics = patient.Clinics
    .Select(clinic => new PatientClinicMembershipDocument(
        clinic.ClinicId, clinic.LegacyPatientCode, clinic.FirstVisitAt, clinic.AddedAt))
    .ToArray(),
```

`ToDomain`:

```csharp
var patient = new Patient(
    document.Id,
    document.FullName,
    document.Source,
    document.VerificationStatus,
    document.PatientCode,
    document.VerifiedAt,
    document.VerifiedBy);

patient.UpdateContact(document.FullName, document.PhoneNumber, document.DateOfBirth);

foreach (var clinic in document.Clinics)
{
    patient.AddClinic(
        clinic.ClinicId,
        clinic.LegacyPatientCode,
        clinic.FirstVisitAt,
        clinic.AddedAt);
}
```

Giữ nguyên phần medical history, teeth, `SetAuditDates`.

**Bước 3 — Repository interface**

Thêm:

```csharp
Task<Patient?> FindByPhoneAndDateOfBirthAsync(
    string phoneNumber, DateOnly dateOfBirth, CancellationToken cancellationToken);
Task<bool> PatientCodeExistsAsync(string patientCode, CancellationToken cancellationToken);
Task<bool> AddClinicAsync(
    Guid patientId, PatientClinicMembership membership, CancellationToken cancellationToken);
Task<bool> UpdateVerificationAsync(Patient patient, CancellationToken cancellationToken);
```

Giữ tạm `PatientCodeExistsAsync(Guid clinicId, string patientCode, ...)`; Task 4 xóa.

**Bước 4 — Mongo repository**

Thay các filter cũ bằng:

```csharp
private static FilterDefinition<PatientDocument> ById(Guid id) =>
    Builders<PatientDocument>.Filter.Eq(x => x.Id, id) &
    Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true);

private static FilterDefinition<PatientDocument> Active(Guid clinicId) =>
    Builders<PatientDocument>.Filter.ElemMatch<PatientClinicMembershipDocument>(
        "clinics", clinic => clinic.ClinicId == clinicId) &
    Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true);
```

Các method cần sửa:

- `GetByIdAsync(clinicId, id)`: `Active(clinicId) & Id == id`.
- `GetPageAsync`: filter `Active(clinicId)`; search thêm `builder.Regex("clinics.legacyPatientCode", pattern)`.
- `GetByIdsAsync`: `Active(clinicId) & In(Id, ids)`.
- `FindByPhoneAndDateOfBirthAsync`:

```csharp
var normalized = MobilePhone.Normalize(phoneNumber);
if (normalized is null) return null;

var filter = Builders<PatientDocument>.Filter.Eq(x => x.PhoneNormalized, normalized) &
             Builders<PatientDocument>.Filter.Eq(x => x.DateOfBirth, dateOfBirth) &
             Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true);

var document = await context.Patients.Find(filter).FirstOrDefaultAsync(cancellationToken);
return document is null ? null : PatientDocumentMapper.ToDomain(document);
```

- `PatientCodeExistsAsync(string)`: tìm toàn cục, kể cả đã xóa mềm.
- `AddClinicAsync`:

```csharp
var filter = Builders<PatientDocument>.Filter.Eq(x => x.Id, patientId) &
             Builders<PatientDocument>.Filter.Ne(x => x.IsDeleted, true) &
             Builders<PatientDocument>.Filter.Not(
                 Builders<PatientDocument>.Filter.ElemMatch<PatientClinicMembershipDocument>(
                     "clinics", clinic => clinic.ClinicId == membership.ClinicId));

var update = Builders<PatientDocument>.Update
    .Push(x => x.Clinics, new PatientClinicMembershipDocument(
        membership.ClinicId, membership.LegacyPatientCode,
        membership.FirstVisitAt, membership.AddedAt))
    .Set(x => x.UpdatedAt, membership.AddedAt);

var result = sessionAccessor.Current is { } session
    ? await context.Patients.UpdateOneAsync(session, filter, update, cancellationToken: cancellationToken)
    : await context.Patients.UpdateOneAsync(filter, update, cancellationToken: cancellationToken);

return result.ModifiedCount > 0;
```

- `UpdateProfileAsync`: filter `ById(patient.Id)`; set `PhoneNormalized`; khi SĐT đổi, loop `patient.Clinics` và gọi `portalAccess.ClearOtpContactAsync(new(patient.Id, clinic.ClinicId), ct)`.
- `UpdateMedicalHistoryAsync` / `UpdateOdontogramAsync`: thay `Active(patient.ClinicId)` bằng `ById(patient.Id)`.
- `SoftDeleteAsync(clinicId, id)`: pull membership; nếu `Clinics.Count == 0` thì set `IsDeleted = true`; gọi `portalAccess.RevokeAsync(new(id, clinicId), ct)`.
- `UpdateVerificationAsync`: filter `Id == patient.Id && VerificationStatus == Pending`; set status, code, verifiedAt, verifiedBy, updatedAt; trả `ModifiedCount > 0`.
- `ReplaceAsync`: filter `ById(patient.Id)`.

**Quy tắc an toàn:** không dùng `GetByIdAsync(Guid id)` (không có clinicId) trong endpoint staff. Nó chỉ dành cho luồng định danh/portal. Mọi đọc hồ sơ của nhân viên phải dùng overload có `clinicId`.

**Bước 5 — Fake repository**

Cập nhật `FakePatientRepository`:

- `GetByIdAsync(clinicId, id)` dùng `patient.HasClinic(clinicId)`.
- `GetByIdsAsync`, `GetPageAsync`, `SoftDeleteAsync` dùng membership.
- Thêm `FindByPhoneAndDateOfBirthAsync`, `PatientCodeExistsAsync(string)`, `AddClinicAsync`, `UpdateVerificationAsync`.
- Giữ method tạm `PatientCodeExistsAsync(Guid clinicId, ...)` gọi method toàn cục.

**Bước 6 — Sửa test fixtures**

Mọi chỗ `new Patient(id, clinicId, name, code)` đổi thành:

```csharp
var patient = new Patient(id, name,
    PatientSource.Staff, PatientVerificationStatus.Verified, code);
patient.AddClinic(clinicId, code, null, DateTimeOffset.UtcNow);
```

Áp dụng cho:

- `PatientServiceMedicalHistoryTests`
- `UpdateToothConditionTests`
- `MedicalImageServiceTests`
- `PatientAccountAccessTests`

**Bước 7 — Test mapper**

`PatientMappingTests.cs`:

```csharp
[Fact]
public void PatientDocumentMapper_RoundTripsGlobalIdentity()
{
    var clinicA = Guid.NewGuid();
    var clinicB = Guid.NewGuid();
    var patient = new Patient(Guid.NewGuid(), "Nguyễn Văn A",
        PatientSource.Staff, PatientVerificationStatus.Verified, "BN-000001");
    patient.UpdateContact("Nguyễn Văn A", "0901234567", new DateOnly(1990, 1, 1));
    patient.AddClinic(clinicA, "BN001", new DateOnly(2025, 1, 1), DateTimeOffset.UtcNow);
    patient.AddClinic(clinicB, null, null, DateTimeOffset.UtcNow);

    var document = PatientDocumentMapper.ToDocument(patient);
    var restored = PatientDocumentMapper.ToDomain(document);

    Assert.Equal("BN-000001", restored.PatientCode);
    Assert.Equal(PatientSource.Staff, restored.Source);
    Assert.Equal(PatientVerificationStatus.Verified, restored.VerificationStatus);
    Assert.Equal(2, restored.Clinics.Count);
    Assert.True(restored.HasClinic(clinicA));
    Assert.True(restored.HasClinic(clinicB));
}
```

**Bước 8 — Chạy toàn bộ test**

```bash
dotnet build
dotnet test
```

**Commit gợi ý:** `refactor(patients): persist global identity with clinic memberships`

---

## Task 4: Application — tạo/xác minh hồ sơ, bỏ lớp tạm

**Files:**
- Modify: `src/DentalManagement.Application/Patients/PatientsService.cs`
- Modify: `src/DentalManagement.Application/Patients/PatientsDTO.cs`
- Modify: `src/DentalManagement.Application/PatientPortal/PortalProfileResolver.cs`
- Modify: `src/DentalManagement.Domain/Patients/Patient.cs` (xóa shim)
- Modify: `src/DentalManagement.Application/Abstractions/Persistence/IPatientRepository.cs` (xóa method tạm)
- Modify: `src/DentalManagement.Api/HostedServices/DatabaseSeedHostedService.cs` (tạo patient mẫu)
- Create: `tests/DentalManagement.Application.Tests/Patients/PatientServiceCreateTests.cs`
- Create: `tests/DentalManagement.Application.Tests/Fakes/TestDoubles.cs`
- Modify: `tests/DentalManagement.Application.Tests/Patients/PatientServiceMedicalHistoryTests.cs`

**Bước 1 — Viết test thất bại**

`TestDoubles.cs`:

```csharp
using DentalManagement.Application.Abstractions.Services;

namespace DentalManagement.Application.Tests.Fakes;

internal sealed class StubClock(DateTimeOffset now) : IClock
{
    public DateTimeOffset UtcNow { get; } = now;
}

internal sealed class StubPatientCodeGenerator : IPatientCodeGenerator
{
    private int _next;

    public Task<string> NextAsync(CancellationToken cancellationToken) =>
        Task.FromResult($"BN-{++_next:D6}");
}
```

`PatientServiceCreateTests.cs`:

```csharp
using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Patients;
using DentalManagement.Application.Tests.Fakes;
using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Application.Tests.Patients;

public sealed class PatientServiceCreateTests
{
    private static readonly Guid ClinicA = Guid.NewGuid();
    private static readonly Guid ClinicB = Guid.NewGuid();
    private static readonly DateOnly Dob = new(1990, 1, 1);

    private static PatientService CreateService(FakePatientRepository repository) =>
        new(repository, new CreatePatientValidator(), new AddMedicalHistoryValidator(),
            new StubPatientCodeGenerator(), new StubClock(DateTimeOffset.UtcNow));

    [Fact]
    public async Task Create_SameClinic_IsIdempotent()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);
        var command = new CreatePatientCommand(
            ClinicA, "Nguyễn Văn A", null, "0901234567", Dob);

        var first = await service.CreateAsync(command, CancellationToken.None);
        var second = await service.CreateAsync(command, CancellationToken.None);

        Assert.True(first.IsSuccess);
        Assert.Equal(first.Value, second.Value);
        Assert.Single(repository.Patients);
        Assert.Single(repository.Patients[0].Clinics);
    }

    [Fact]
    public async Task Create_OtherClinic_AddsMembershipInsteadOfDuplicate()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);

        var first = await service.CreateAsync(new CreatePatientCommand(
            ClinicA, "Nguyễn Văn A", null, "0901234567", Dob), CancellationToken.None);
        var second = await service.CreateAsync(new CreatePatientCommand(
            ClinicB, "Nguyễn Văn A", null, "0901234567", Dob), CancellationToken.None);

        Assert.Equal(first.Value, second.Value);
        Assert.Single(repository.Patients);
        Assert.True(repository.Patients[0].HasClinic(ClinicA));
        Assert.True(repository.Patients[0].HasClinic(ClinicB));
    }

    [Fact]
    public async Task Create_StaffPatient_IsVerifiedWithGlobalCode()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);

        var result = await service.CreateAsync(new CreatePatientCommand(
            ClinicA, "Nguyễn Văn A", null, "0901234567", Dob), CancellationToken.None);

        Assert.True(result.IsSuccess);
        var patient = Assert.Single(repository.Patients);
        Assert.Equal(PatientVerificationStatus.Verified, patient.VerificationStatus);
        Assert.Matches(@"^BN-\d{6}$", patient.PatientCode);
    }

    [Fact]
    public async Task Verify_PendingPatient_AssignsGlobalCode()
    {
        var repository = new FakePatientRepository();
        var service = CreateService(repository);
        var patient = new Patient(Guid.NewGuid(), "Lê Văn C",
            PatientSource.Portal, PatientVerificationStatus.Pending);
        patient.AddClinic(ClinicA, null, null, DateTimeOffset.UtcNow);
        repository.Patients.Add(patient);

        var result = await service.VerifyAsync(new VerifyPatientCommand(
            ClinicA, patient.Id, Guid.NewGuid()), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal(PatientVerificationStatus.Verified, result.Value!.VerificationStatus);
        Assert.Matches(@"^BN-\d{6}$", result.Value.PatientCode);
    }
}
```

**Bước 2 — Chạy test, xác nhận fail**

```bash
dotnet test tests/DentalManagement.Application.Tests --filter PatientServiceCreateTests
```

**Bước 3 — Service**

Thêm `using DentalManagement.Application.Abstractions.Services;` vào `PatientsService.cs`.

Constructor:

```csharp
public sealed class PatientService(
    IPatientRepository patients,
    IValidator<CreatePatientCommand> validator,
    IValidator<AddMedicalHistoryCommand> historyValidator,
    IPatientCodeGenerator codeGenerator,
    IClock clock)
```

`CreateAsync`:

```csharp
var validation = await validator.ValidateAsync(command, cancellationToken);
if (!validation.IsValid)
    return Result<Guid>.Failure("patient.invalid",
        string.Join(" ", validation.Errors.Select(x => x.ErrorMessage)));

var legacyCode = string.IsNullOrWhiteSpace(command.PatientCode)
    ? null
    : command.PatientCode.Trim();

var normalizedPhone = MobilePhone.Normalize(command.PhoneNumber);
if (normalizedPhone is not null && command.DateOfBirth is { } dateOfBirth)
{
    var existing = await patients.FindByPhoneAndDateOfBirthAsync(
        normalizedPhone, dateOfBirth, cancellationToken);

    if (existing is not null)
    {
        if (existing.HasClinic(command.ClinicId))
            return Result<Guid>.Success(existing.Id);

        var membership = new PatientClinicMembership(
            command.ClinicId, legacyCode, null, clock.UtcNow);

        if (!await patients.AddClinicAsync(existing.Id, membership, cancellationToken))
            return Result<Guid>.Failure(
                "patient.not_found", "Không thể gắn hồ sơ vào phòng khám.");

        return Result<Guid>.Success(existing.Id);
    }
}

var patient = new Patient(
    Guid.NewGuid(),
    command.FullName,
    PatientSource.Staff,
    PatientVerificationStatus.Verified,
    await codeGenerator.NextAsync(cancellationToken));

patient.UpdateContact(command.FullName, command.PhoneNumber, command.DateOfBirth);
patient.AddClinic(command.ClinicId, legacyCode, null, clock.UtcNow);

try
{
    await patients.AddAsync(patient, cancellationToken);
}
catch (DuplicatePatientCodeException)
{
    return Result<Guid>.Failure(
        "patient.duplicate_code", "Mã bệnh nhân đã tồn tại.");
}

return Result<Guid>.Success(patient.Id);
```

`UpdateAsync`:

- Bỏ kiểm tra `PatientCodeExistsAsync`.
- Đổi sang `patient.UpdateContact(command.FullName, command.PhoneNumber, command.DateOfBirth)`.
- Xóa `PatientCode` khỏi `UpdatePatientCommand`; khi validate, truyền `null` cho `PatientCode`:
  ```csharp
  var validation = await validator.ValidateAsync(new CreatePatientCommand(
      command.ClinicId, command.FullName, null,
      command.PhoneNumber, command.DateOfBirth), cancellationToken);
  ```
- Xóa method `UpdateProfile` cũ trong `Patient`.
- Cập nhật `PatientServiceMedicalHistoryTests` để truyền thêm `StubPatientCodeGenerator` và `StubClock` vào constructor `PatientService`.

`VerifyAsync`:

```csharp
public async Task<Result<PatientDto>> VerifyAsync(
    VerifyPatientCommand command, CancellationToken cancellationToken)
{
    var patient = await patients.GetByIdAsync(
        command.ClinicId, command.PatientId, cancellationToken);

    if (patient is null)
        return Result<PatientDto>.Failure(
            "patient.not_found", "Không tìm thấy bệnh nhân.");

    if (patient.VerificationStatus == PatientVerificationStatus.Pending)
    {
        var code = await codeGenerator.NextAsync(cancellationToken);
        if (patient.Verify(command.StaffId, code, clock.UtcNow) &&
            !await patients.UpdateVerificationAsync(patient, cancellationToken))
        {
            patient = await patients.GetByIdAsync(
                command.ClinicId, command.PatientId, cancellationToken);

            if (patient is null)
                return Result<PatientDto>.Failure(
                    "patient.not_found", "Không tìm thấy bệnh nhân.");
        }
    }

    return Result<PatientDto>.Success(PatientDto.FromDomain(patient));
}
```

Thêm command:

```csharp
public sealed record VerifyPatientCommand(Guid ClinicId, Guid PatientId, Guid StaffId);
```

**Bước 4 — DTO**

```csharp
public sealed record PatientClinicDto(
    Guid ClinicId,
    string? LegacyPatientCode,
    DateOnly? FirstVisitAt,
    DateTimeOffset AddedAt)
{
    public static PatientClinicDto FromDomain(PatientClinicMembership membership) =>
        new(membership.ClinicId, membership.LegacyPatientCode,
            membership.FirstVisitAt, membership.AddedAt);
}

public sealed record PatientDto(
    Guid Id,
    string FullName,
    string? PatientCode,
    string? PhoneNumber,
    DateOnly? DateOfBirth,
    PatientSource Source,
    PatientVerificationStatus VerificationStatus,
    DateTimeOffset? VerifiedAt,
    IReadOnlyList<PatientClinicDto> Clinics,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<MedicalHistoryItemDto> MedicalHistory,
    IReadOnlyList<ToothConditionDto> Odontogram)
```

`FromDomain` map đầy đủ; bỏ `patient.ClinicId`.

**Bước 5 — Portal resolver**

Trong `DescribeAsync`, đổi `patient.ClinicId` thành `identity.ClinicId`:

```csharp
new(patient.Id, identity.ClinicId, patient.FullName, patient.PatientCode,
    clinic.Name, relationship, verifiedAt, lastUsedAt)
```

**Bước 6 — Xóa shim**

- Xóa constructor cũ trong `Patient`.
- Xóa property `ClinicId`.
- Xóa `UpdateProfile` cũ nếu không còn dùng.
- Xóa `PatientCodeExistsAsync(Guid clinicId, ...)` khỏi interface, Mongo repo, fake.

Chạy:

```bash
rg "patient\.ClinicId|\.ClinicId" src tests -g '*.cs' | rg -i patient
```

Sửa các chỗ còn lại.

**Bước 7 — Seed patient mẫu**

Trong `DatabaseSeedHostedService`, resolve generator:

```csharp
var codeGenerator = scope.ServiceProvider.GetRequiredService<IPatientCodeGenerator>();
```

Mỗi patient mẫu:

```csharp
var code = await codeGenerator.NextAsync(cancellationToken);
var patient = new Patient(Guid.NewGuid(), "Bệnh nhân thử 001",
    PatientSource.Staff, PatientVerificationStatus.Verified, code);
patient.UpdateContact("Bệnh nhân thử 001", "0900 000 001", new DateOnly(1990, 5, 15));
patient.AddClinic(defaultClinic.Id, "BN-2026-0001", null, clock.UtcNow);
```

Fallback `?? new Patient(...)` cũng đổi theo.

**Bước 8 — Chạy test**

```bash
dotnet build
dotnet test
```

**Commit gợi ý:** `feat(patients): create and verify global patient profiles`

---

## Task 5: API — endpoint xác minh và quyền

**Files:**
- Modify: `src/DentalManagement.Api/Endpoints/PatientEndpoint.cs`
- Modify: `src/DentalManagement.Application/Security/DefaultPermissions.cs`
- Modify: `src/DentalManagement.Api/HostedServices/DatabaseSeedHostedService.cs` (role permissions)

**Bước 1 — Permission**

`DefaultPermissions.Patients`:

```csharp
public const string Verify = "patients.verify";
```

Thêm vào `All` sau `Patients.Delete`.

**Bước 2 — Endpoint**

Tách request:

```csharp
public sealed record CreatePatientRequest(
    string FullName,
    string? PatientCode = null,
    string? PhoneNumber = null,
    DateOnly? DateOfBirth = null);

public sealed record UpdatePatientRequest(
    string FullName,
    string? PhoneNumber = null,
    DateOnly? DateOfBirth = null);
```

POST dùng `CreatePatientRequest`; PUT dùng `UpdatePatientRequest`.

Thêm endpoint:

```csharp
group.MapPost("/{id:guid}/verify", async (
    Guid id,
    [FromServices] ICurrentUser user,
    [FromServices] PatientService service,
    [FromServices] IAuditRepository audit,
    [FromServices] IClock clock,
    HttpContext context,
    CancellationToken ct) =>
{
    var result = await service.VerifyAsync(
        new VerifyPatientCommand(user.ClinicId!.Value, id, user.UserId!.Value), ct);

    if (result.IsFailure) return ToProblem(result.Error!);

    await audit.AppendAsync(new(Guid.NewGuid(), clock.UtcNow, user.UserId!.Value,
        context.Connection.RemoteIpAddress?.ToString(), "patient.verify",
        "patient", id, null, null, null, user.ClinicId), ct);

    return Results.Ok(result.Value);
})
.WithName("VerifyPatient")
.RequireAuthorization(DefaultPermissions.Patients.Verify)
.Produces<PatientDto>()
.ProducesProblem(404);
```

**Bước 3 — Seed quyền**

- Doctor: thêm `DefaultPermissions.Patients.Verify` vào danh sách tạo role và block repair.
- Receptionist: thêm vào danh sách tạo role và block repair.

**Bước 4 — Build/test**

```bash
dotnet build
dotnet test
```

**Commit gợi ý:** `feat(patients): expose verification endpoint and permission`

---

## Task 6: Migration, index, backfill

**Files:**
- Modify: `src/DentalManagement.Infrastructure/Persistence/Indexes/MongoIndexInitializer.cs`
- Create: `src/DentalManagement.Infrastructure/Persistence/Migrations/GlobalPatientBackfill.cs`
- Modify: `src/DentalManagement.Infrastructure/Persistence/Migrations/MongoDataMigrationHostedService.cs`
- Modify: `src/DentalManagement.Infrastructure/DependencyInjection/ServiceCollectionExtensions.cs`

**Bước 1 — Index initializer**

- Xóa block tạo `uq_patients_clinic_patient_code`.
- Thêm:

```csharp
await _context.Patients.Indexes.CreateManyAsync(
[
    new CreateIndexModel<PatientDocument>(
        Builders<PatientDocument>.IndexKeys.Ascending("clinics.clinicId"),
        new CreateIndexOptions { Name = "ix_patients_clinics_clinic" }),
    new CreateIndexModel<PatientDocument>(
        Builders<PatientDocument>.IndexKeys
            .Ascending(document => document.PhoneNormalized)
            .Ascending(document => document.DateOfBirth),
        new CreateIndexOptions { Name = "ix_patients_phone_dob" })
], cancellationToken: cancellationToken);
```

Không tạo `uq_patients_patient_code` ở đây; migration tạo sau backfill.

**Bước 2 — Backfill**

`GlobalPatientBackfill`:

```csharp
using System.Text.RegularExpressions;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Domain.Patients;
using DentalManagement.Infrastructure.Persistence.Documents;
using MongoDB.Bson;
using MongoDB.Driver;

namespace DentalManagement.Infrastructure.Persistence.Migrations;

public sealed class GlobalPatientBackfill(
    MongoDatabaseContext database,
    IPatientCodeGenerator codes)
{
    public async Task ApplyAsync(CancellationToken ct)
    {
        var patients = database.Patients;

        // 1. Bỏ unique index cũ.
        try
        {
            await patients.Indexes.DropOneAsync("uq_patients_clinic_patient_code", ct);
        }
        catch (MongoCommandException exception) when (exception.Code == 27)
        {
            // Index không còn.
        }

        // 2. Khởi tạo counter từ các mã BN-###### đã có.
        await SeedCounterAsync(ct);

        // 3. Backfill các document chưa có membership.
        var pendingFilter = Builders<PatientDocument>.Filter.Or(
            Builders<PatientDocument>.Filter.Exists("clinics", false),
            Builders<PatientDocument>.Filter.Size("clinics", 0));

        var pending = await patients.Find(pendingFilter)
            .SortBy(document => document.CreatedAt)
            .ThenBy(document => document.Id)
            .ToListAsync(ct);

        var all = await patients.Find(Builders<PatientDocument>.Filter.Empty).ToListAsync(ct);
        var counts = all
            .Where(document => !string.IsNullOrWhiteSpace(document.PatientCode))
            .GroupBy(document => document.PatientCode!.Trim(), StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.Count(), StringComparer.OrdinalIgnoreCase);
        var claimed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var patientDocument in pending)
        {
            if (patientDocument.ClinicId is not { } clinicId) continue;

            var legacyCode = patientDocument.PatientCode?.Trim();
            var code = !string.IsNullOrWhiteSpace(legacyCode) &&
                       counts.GetValueOrDefault(legacyCode) == 1 &&
                       claimed.Add(legacyCode)
                ? legacyCode
                : await NextUniqueAsync(claimed, ct);

            var membership = new PatientClinicMembershipDocument(
                clinicId,
                legacyCode,
                DateOnly.FromDateTime(patientDocument.CreatedAt.UtcDateTime),
                patientDocument.CreatedAt);

            var update = Builders<PatientDocument>.Update
                .Set(item => item.PatientCode, code)
                .Set(item => item.Source, PatientSource.Staff)
                .Set(item => item.VerificationStatus, PatientVerificationStatus.Verified)
                .Set(item => item.VerifiedAt, patientDocument.UpdatedAt)
                .Set(item => item.PhoneNormalized, MobilePhone.Normalize(patientDocument.PhoneNumber))
                .Set(item => item.Clinics, new[] { membership });

            await patients.UpdateOneAsync(
                item => item.Id == patientDocument.Id, update, cancellationToken: ct);
        }

        // 4. Chống trùng mã nếu migration bị chạy lại giữa chừng.
        await DeduplicateCodesAsync(ct);

        // 5. Tạo unique index toàn cục sau cùng.
        await patients.Indexes.CreateOneAsync(
            new CreateIndexModel<PatientDocument>(
                Builders<PatientDocument>.IndexKeys.Ascending(document => document.PatientCode),
                new CreateIndexOptions<PatientDocument>
                {
                    Unique = true,
                    Name = "uq_patients_patient_code",
                    PartialFilterExpression = Builders<PatientDocument>.Filter
                        .Type(document => document.PatientCode, BsonType.String)
                }),
            cancellationToken: ct);
    }

    private async Task SeedCounterAsync(CancellationToken ct)
    {
        var existing = await database.Patients
            .Find(Builders<PatientDocument>.Filter.Ne(document => document.PatientCode, null))
            .Project(document => document.PatientCode)
            .ToListAsync(ct);

        var max = 0L;
        foreach (var code in existing)
        {
            var match = Regex.Match(code ?? string.Empty, @"^BN-(\d{6})$");
            if (match.Success && long.TryParse(match.Groups[1].Value, out var value))
                max = Math.Max(max, value);
        }

        var counters = database.GetCollection<BsonDocument>(CollectionNames.Counters);
        await counters.UpdateOneAsync(
            Builders<BsonDocument>.Filter.Eq("_id", "patientCode"),
            Builders<BsonDocument>.Update.Max("seq", max),
            new UpdateOptions { IsUpsert = true },
            ct);
    }

    private async Task DeduplicateCodesAsync(CancellationToken ct)
    {
        var documents = await database.Patients
            .Find(Builders<PatientDocument>.Filter.Empty)
            .SortBy(document => document.CreatedAt)
            .ThenBy(document => document.Id)
            .ToListAsync(ct);

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var document in documents)
        {
            if (document.VerificationStatus == PatientVerificationStatus.Pending) continue;

            var code = document.PatientCode?.Trim();
            if (!string.IsNullOrWhiteSpace(code) && seen.Add(code)) continue;

            var replacement = await NextUniqueAsync(seen, ct);
            await database.Patients.UpdateOneAsync(
                item => item.Id == document.Id,
                Builders<PatientDocument>.Update.Set(item => item.PatientCode, replacement),
                cancellationToken: ct);
        }
    }

    private async Task<string> NextUniqueAsync(HashSet<string> claimed, CancellationToken ct)
    {
        while (true)
        {
            var code = await codes.NextAsync(ct);
            if (claimed.Add(code)) return code;
        }
    }
}
```

**Lưu ý:** không đặt lambda parameter trùng tên biến vòng lặp (`document => document.Id == document.Id` sẽ không compile). Dùng `item` như code trên.

Áp dụng tương tự cho `DeduplicateCodesAsync`.

**Bước 3 — Hosted service**

Sửa `MongoDataMigrationHostedService` để chạy 2 migration tuần tự:

```csharp
private const string PortalLinksMigration = "2026-12-portal-account-links-v1";
private const string GlobalPatientMigration = "2026-12-global-patient-v1";
```

Thêm `GlobalPatientBackfill globalPatients` vào constructor. Trong `StartAsync`:

```csharp
await RunOnceAsync(PortalLinksMigration,
    () => portalLinks.ApplyAsync(clock.UtcNow, cancellationToken), cancellationToken);
await RunOnceAsync(GlobalPatientMigration,
    () => globalPatients.ApplyAsync(cancellationToken), cancellationToken);
return;
```

Helper:

```csharp
private async Task RunOnceAsync(string id, Func<Task> apply, CancellationToken ct)
{
    var migrations = database.GetCollection<SchemaMigrationDocument>(
        CollectionNames.SchemaMigrations);

    if (await migrations.Find(document => document.Id == id).AnyAsync(ct)) return;

    await apply();

    try
    {
        await migrations.InsertOneAsync(new SchemaMigrationDocument
        {
            Id = id,
            AppliedAt = clock.UtcNow.UtcDateTime
        }, cancellationToken: ct);
    }
    catch (MongoWriteException exception)
        when (exception.WriteError.Category == ServerErrorCategory.DuplicateKey)
    {
        // Instance khác đã đánh dấu.
    }
}
```

**Bước 4 — DI**

```csharp
services.AddSingleton<GlobalPatientBackfill>();
```

**Bước 5 — Chạy migration trên DB local**

```bash
# Mongo replica set
docker compose up -d mongo
# API
dotnet run --project src/DentalManagement.Api
```

Kiểm tra log không có lỗi `E11000`. Kiểm tra index:

```bash
mongosh "mongodb://127.0.0.1:27018/dental?replicaSet=rs0" --eval "db.patients.getIndexes()"
```

Kỳ vọng có `uq_patients_patient_code` unique và `ix_patients_clinics_clinic`.

**Commit gợi ý:** `feat(patients): migrate legacy patients to global identities`

---

## Task 7: Frontend tối thiểu

**Files:**
- Modify: `frontend/src/types/patient.ts`
- Modify: `frontend/src/features/patients/PatientFormDrawer.tsx`
- Modify: `frontend/src/app/(dashboard)/patients/[id]/page.tsx` (badge xác minh + chi nhánh)

**Bước 1 — Types**

```ts
export type PatientSource = "Staff" | "Portal";
export type PatientVerificationStatus = "Pending" | "Verified";

export interface PatientClinicMembership {
  clinicId: string;
  legacyPatientCode?: string | null;
  firstVisitAt?: string | null;
  addedAt: string;
}

export interface PatientListItem {
  id: string;
  patientCode?: string;
  fullName: string;
  phoneNumber?: string;
  dateOfBirth?: string;
  source?: PatientSource;
  verificationStatus?: PatientVerificationStatus;
  verifiedAt?: string | null;
  clinics?: PatientClinicMembership[];
  createdAt?: string;
  updatedAt?: string;
}
```

Xóa `clinicId?` khỏi `PatientListItem`; xóa `patientCode` khỏi `CreatePatientRequest`/`UpdatePatientRequest` (hoặc giữ optional để tương thích, nhưng form không gửi).

**Bước 2 — Form**

- Xóa state `patientCode`, input mã bệnh nhân, và `patientCode` khỏi payload create/update.
- Hiển thị mã hiện tại dạng read-only khi edit:

```tsx
{isEditing && patientToEdit?.patientCode && (
  <p className="text-sm text-slate-500">
    Mã bệnh nhân: {patientToEdit.patientCode}
  </p>
)}
```

**Bước 3 — Chi tiết bệnh nhân**

Thêm badge cạnh tên:

```tsx
{patient.verificationStatus === "Pending" ? (
  <span className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-700">
    Chờ xác minh
  </span>
) : (
  <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs text-emerald-700">
    Đã xác minh
  </span>
)}
```

Thêm danh sách chi nhánh:

```tsx
{patient.clinics?.length ? (
  <div className="mt-3 text-sm text-slate-600">
    Đã tiếp nhận tại: {patient.clinics.length} chi nhánh
  </div>
) : null}
```

**Bước 4 — Typecheck/build**

```bash
cd frontend
npm run build
```

**Commit gợi ý:** `feat(patients): show global patient identity in staff UI`

---

## Task 8: Verification cuối

**Bước 1 — Backend**

```bash
dotnet build
dotnet test
```

Kỳ vọng: toàn bộ test pass, không warning mới.

**Bước 2 — Frontend**

```bash
cd frontend
npm run build
```

**Bước 3 — E2E script**

Tạo `tests/integration/global-patient-flow.mjs`:

```js
import assert from "node:assert/strict";

const origin = new URL(process.env.DENTAL_SMOKE_URL ?? "");
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname),
  "Use an isolated local API.");

async function api(path, { method = "GET", token, payload, status = 200 } = {}) {
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(payload ? { "Content-Type": "application/json" } : {})
    },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const body = await response.json().catch(() => undefined);
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(body)}`);
  return body;
}

const login = async (email) => (await api("/auth/login", {
  method: "POST",
  payload: { email, password: "Password123!" }
})).accessToken;

let token = await login("admin@clinic.vn");

const clinics = await api("/clinics?page=1&pageSize=10", { token });
const clinicA = clinics.items[0];
let clinicB = clinics.items[1];
if (!clinicB) {
  clinicB = await api("/clinics", {
    method: "POST", token,
    payload: { name: `Chi nhánh E2E ${Date.now()}`, address: "E2E" }
  });
}

const phone = "0901234567";
const dob = "1990-01-01";

const first = await api("/patients", {
  method: "POST", token,
  payload: { fullName: "Nguyễn Văn E2E", phoneNumber: phone, dateOfBirth: dob }
});

const created = await api(`/patients/${first.id}`, { token });
assert.match(created.patientCode ?? "", /^BN-\d{6}$/);
assert.equal(created.verificationStatus, "Verified");
assert.equal(created.clinics.length, 1);

// Chuyển sang chi nhánh B, tạo cùng người.
token = (await api("/auth/switch-clinic", {
  method: "POST", token, payload: { targetClinicId: clinicB.id }
})).accessToken;

const second = await api("/patients", {
  method: "POST", token,
  payload: { fullName: "Nguyễn Văn E2E", phoneNumber: phone, dateOfBirth: dob }
});
assert.equal(second.id, first.id);

const inB = await api(`/patients/${first.id}`, { token });
assert.equal(inB.clinics.length, 2);
assert.ok(inB.clinics.some((clinic) => clinic.clinicId === clinicA.id));
assert.ok(inB.clinics.some((clinic) => clinic.clinicId === clinicB.id));

// Xác minh idempotent.
const verified = await api(`/patients/${first.id}/verify`, { method: "POST", token });
assert.equal(verified.patientCode, created.patientCode);
assert.equal(verified.verificationStatus, "Verified");

// Chi nhánh C không có membership → 404.
const clinicC = await api("/clinics", {
  method: "POST", token,
  payload: { name: `Chi nhánh E2E C ${Date.now()}`, address: "E2E" }
});
token = (await api("/auth/switch-clinic", {
  method: "POST", token, payload: { targetClinicId: clinicC.id }
})).accessToken;
await api(`/patients/${first.id}`, { token, status: 404 });
```

Chạy:

```bash
DENTAL_SMOKE_URL=http://localhost:5260 node tests/integration/global-patient-flow.mjs
```

**Bước 4 — Kiểm tra migration**

- Restart API lần 2; log không chạy lại backfill.
- `db.schemaMigrations.find()` có `2026-12-global-patient-v1`.
- `db.patients.getIndexes()` có unique `uq_patients_patient_code`.
- Không còn `uq_patients_clinic_patient_code`.

**Bước 5 — Cập nhật docs**

- `docs/PATIENT_PORTAL_MULTI_PROFILE.md`: ghi chú Phase 1 đã có global patient, Phase 3 sẽ bỏ `clinicId` khỏi link.
- `docs/GLOBAL_PATIENT_MODEL.md`: đánh dấu Phase 1 hoàn thành.

**Commit gợi ý:** `test(patients): verify global patient flow end to end`

---

## Definition of Done

- [ ] `dotnet build` pass.
- [ ] `dotnet test` pass toàn bộ.
- [ ] `npm run build` trong `frontend` pass.
- [ ] Tạo cùng SĐT + ngày sinh ở 2 chi nhánh trả cùng `patientId`, `clinics.length = 2`.
- [ ] Chi nhánh không có membership trả 404.
- [ ] Mã bệnh nhân toàn cục dạng `BN-000001`, unique.
- [ ] Verify idempotent, có audit `patient.verify`.
- [ ] Migration chạy lại không lỗi, marker + unique index tồn tại.
- [ ] Không còn `Patient.ClinicId` trong code.
- [ ] Portal hiện tại vẫn hoạt động (link cũ giữ `clinicId`).
- [ ] Không sửa `.env`; không merge PR #3.

---

## Ghi chú cho Phase 2–5

- **Phase 2:** thêm `patients.read_all`; endpoint đọc cross-clinic; audit mọi lần đọc ngoài chi nhánh.
- **Phase 3:** bỏ `clinicId` khỏi `PatientAccountLink`; tạo hồ sơ `Pending` từ portal; booking chọn chi nhánh; switcher.
- **Phase 4:** UI nhân viên xác minh, danh sách merge candidates.
- **Phase 5:** merge tool + contract migration (xóa `clinicId` khỏi `PatientDocument`, xóa `legacyPatientCode` nếu đã chuyển đổi).
