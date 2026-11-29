using DentalManagement.Domain.Appointments;
using DentalManagement.Domain.Doctors;

namespace DentalManagement.Application.Appointments;

public static class AppointmentSchedule
{
    public static readonly TimeSpan ClinicOffset = TimeSpan.FromHours(7);

    public static bool Covers(Doctor doctor, Guid clinicId, DateTimeOffset startsAt, DateTimeOffset? endsAt)
    {
        var lastLocalInstant = DateTimeOffset.MaxValue.Subtract(ClinicOffset);
        if (startsAt > lastLocalInstant || endsAt > lastLocalInstant ||
            (endsAt is null && startsAt > lastLocalInstant.Subtract(Appointment.DefaultDuration)))
            return false;

        var localStart = startsAt.ToOffset(ClinicOffset);
        var localEnd = (endsAt ?? startsAt.Add(Appointment.DefaultDuration)).ToOffset(ClinicOffset);
        if (localEnd <= localStart || localStart.Date != localEnd.Date)
            return false;

        var dayOfWeek = WorkScheduleItem.NormalizeDayOfWeek((int)localStart.DayOfWeek);
        var startTime = TimeOnly.FromDateTime(localStart.DateTime);
        var endTime = TimeOnly.FromDateTime(localEnd.DateTime);

        return doctor.WorkSchedules.Any(schedule =>
            (schedule.ClinicId ?? doctor.ClinicId) == clinicId
            && schedule.Covers(dayOfWeek, startTime, endTime));
    }
}
