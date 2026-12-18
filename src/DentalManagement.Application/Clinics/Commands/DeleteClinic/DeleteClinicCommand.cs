using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Clinics.Commands.DeleteClinic;

public sealed record DeleteClinicCommand(Guid Id);

public sealed class DeleteClinicCommandHandler(IClinicRepository clinics, ITransactionRunner transactions,
    ClinicLoginAccount login) : ICommandHandler<DeleteClinicCommand, Result>
{
    public Task<Result> Handle(DeleteClinicCommand command, CancellationToken cancellationToken) =>
        transactions.ExecuteAsync(ct => SaveAsync(command, ct), cancellationToken);

    private async Task<Result> SaveAsync(DeleteClinicCommand command, CancellationToken cancellationToken)
    {
        var clinic = await clinics.GetByIdAsync(command.Id, cancellationToken);
        if (clinic is null)
        {
            return Result.Failure("clinic.not_found", "Không tìm thấy thông tin phòng khám cần xóa.");
        }

        await login.DisableAsync(command.Id, cancellationToken);
        await clinics.DeleteAsync(command.Id, cancellationToken);
        return Result.Success();
    }
}
