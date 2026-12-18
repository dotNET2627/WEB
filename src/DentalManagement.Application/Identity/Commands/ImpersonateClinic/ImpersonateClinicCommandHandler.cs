using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Abstractions.Services;
using DentalManagement.Application.Common;
using DentalManagement.Application.Identity;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Identity;

namespace DentalManagement.Application.Identity.Commands.ImpersonateClinic;

public sealed class ImpersonateClinicCommandHandler : ICommandHandler<ImpersonateClinicCommand, Result<ImpersonateClinicResponseDto>>
{
    private readonly IUserRepository _userRepository;
    private readonly IRoleRepository _roleRepository;
    private readonly IClinicRepository _clinics;
    private readonly ICurrentUser _currentUser;
    private readonly ITokenService _tokenService;
    private readonly IClock _clock;
    private readonly IAuditRepository _audit;

    public ImpersonateClinicCommandHandler(
        IUserRepository userRepository,
        IRoleRepository roleRepository,
        IClinicRepository clinics,
        ICurrentUser currentUser,
        ITokenService tokenService,
        IClock clock,
        IAuditRepository audit)
    {
        _userRepository = userRepository;
        _roleRepository = roleRepository;
        _clinics = clinics;
        _currentUser = currentUser;
        _tokenService = tokenService;
        _clock = clock;
        _audit = audit;
    }

    public async Task<Result<ImpersonateClinicResponseDto>> Handle(ImpersonateClinicCommand command, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.UserId.HasValue)
        {
            return Result<ImpersonateClinicResponseDto>.Failure("auth.unauthorized", "Yêu cầu đăng nhập để thực hiện chuyển đổi chi nhánh.");
        }

        var user = await _userRepository.GetByIdAsync(_currentUser.UserId.Value, cancellationToken);
        if (user is null || !user.IsActive)
        {
            return Result<ImpersonateClinicResponseDto>.Failure("auth.account_disabled", "Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.");
        }

        if (!_currentUser.Roles.Any(r => string.Equals(r, "SuperAdmin", StringComparison.OrdinalIgnoreCase)))
        {
            return Result<ImpersonateClinicResponseDto>.Failure("auth.forbidden", "Chỉ SuperAdmin mới được thực hiện tính năng này.");
        }

        var clinic = await _clinics.GetByIdAsync(command.TargetClinicId, cancellationToken);
        if (clinic is null || !clinic.IsActive)
        {
            return Result<ImpersonateClinicResponseDto>.Failure("auth.clinic_not_found", "Phòng khám không tồn tại hoặc đã ngừng hoạt động.");
        }

        // Resolve roles for target clinic (system-level roles + clinic-level roles)
        var systemRoleIds = user.GetRoleIdsForClinic(Guid.Empty);
        var clinicRoleIds = user.GetRoleIdsForClinic(command.TargetClinicId);
        var allRoleIds = systemRoleIds.Concat(clinicRoleIds).Distinct().ToList();

        var roles = await _roleRepository.GetByIdsAsync(allRoleIds, cancellationToken);
        var roleNames = roles.Select(r => r.Name).Distinct().ToList();
        var permissions = roles.SelectMany(r => r.Permissions).Distinct().ToList();

        var now = _clock.UtcNow;
        var accessToken = _tokenService.GenerateAccessToken(user, command.TargetClinicId, roleNames, permissions);

        // Audit log
        await _audit.AppendAsync(new(
            Guid.NewGuid(),
            now,
            _currentUser.UserId.Value,
            null,
            "auth.clinic_impersonated",
            "clinic",
            command.TargetClinicId,
            null,
            _currentUser.ClinicId?.ToString(),
            command.TargetClinicId.ToString(),
            command.TargetClinicId), cancellationToken);

        var response = new ImpersonateClinicResponseDto(
            accessToken,
            ExpiresIn: 15 * 60,
            command.TargetClinicId,
            roleNames,
            permissions);

        return Result<ImpersonateClinicResponseDto>.Success(response);
    }
}