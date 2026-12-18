namespace DentalManagement.Application.Identity.Commands.ImpersonateClinic;

public sealed record ImpersonateClinicCommand(Guid TargetClinicId);

public sealed record ImpersonateClinicResponseDto(
    string AccessToken,
    int ExpiresIn,
    Guid ClinicId,
    IReadOnlyList<string> RoleNames,
    IReadOnlyList<string> Permissions);