using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Appointments.CheckInAppointment;

public sealed class CheckInAppointmentHandler
    : ICommandHandler<CheckInAppointmentCommand, Result>
{
    private readonly IAppointmentRepository _appointments;
    private readonly ITransactionRunner _transactionRunner;

    public CheckInAppointmentHandler(
        IAppointmentRepository appointments,
        ITransactionRunner transactionRunner)
    {
        _appointments = appointments;
        _transactionRunner = transactionRunner;
    }

    public Task<Result> Handle(CheckInAppointmentCommand command, CancellationToken cancellationToken) =>
        _transactionRunner.ExecuteAsync(async ct =>
        {
            var appointment = await _appointments.GetByIdAsync(command.AppointmentId, ct);
            if (appointment is null || appointment.ClinicId != command.ClinicId)
            {
                return Result.Failure("appointment.not_found",
                    $"Không tìm thấy lịch hẹn với id '{command.AppointmentId}'.");
            }

            var result = appointment.CheckIn();
            if (result.IsFailure) return result;

            await _appointments.ReplaceAsync(appointment, ct);

            return Result.Success();
        }, cancellationToken);
}
