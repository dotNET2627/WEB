using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;

namespace DentalManagement.Application.Appointments.StartExam;

public sealed class StartExamHandler
    : ICommandHandler<StartExamCommand, Result>
{
    private readonly IAppointmentRepository _appointments;
    private readonly ITransactionRunner _transactionRunner;

    public StartExamHandler(
        IAppointmentRepository appointments,
        ITransactionRunner transactionRunner)
    {
        _appointments = appointments;
        _transactionRunner = transactionRunner;
    }

    public Task<Result> Handle(StartExamCommand command, CancellationToken cancellationToken) =>
        _transactionRunner.ExecuteAsync(async ct =>
        {
            var appointment = await _appointments.GetByIdAsync(command.AppointmentId, ct);
            if (appointment is null || appointment.ClinicId != command.ClinicId
                || (command.DoctorId is { } doctorId && appointment.DoctorId != doctorId))
            {
                return Result.Failure("appointment.not_found",
                    $"Không tìm thấy lịch hẹn với id '{command.AppointmentId}'.");
            }

            var result = appointment.StartExam();
            if (result.IsFailure) return result;

            await _appointments.ReplaceAsync(appointment, ct);

            return Result.Success();
        }, cancellationToken);
}
