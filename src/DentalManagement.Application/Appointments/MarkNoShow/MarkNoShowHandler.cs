using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Appointments.MarkNoShow;

public sealed class MarkNoShowHandler
    : ICommandHandler<MarkNoShowCommand, Result>
{
    private readonly IAppointmentRepository _appointments;
    private readonly ITransactionRunner _transactionRunner;

    public MarkNoShowHandler(
        IAppointmentRepository appointments,
        ITransactionRunner transactionRunner)
    {
        _appointments = appointments;
        _transactionRunner = transactionRunner;
    }

    public Task<Result> Handle(MarkNoShowCommand command, CancellationToken cancellationToken) =>
        _transactionRunner.ExecuteAsync(async ct =>
        {
            var appointment = await _appointments.GetByIdAsync(command.AppointmentId, ct);
            if (appointment is null || appointment.ClinicId != command.ClinicId)
            {
                return Result.Failure("appointment.not_found",
                    $"Không tìm thấy lịch hẹn với id '{command.AppointmentId}'.");
            }

            var result = appointment.MarkNoShow();
            if (result.IsFailure) return result;

            await _appointments.ReplaceAsync(appointment, ct);

            return Result.Success();
        }, cancellationToken);
}
