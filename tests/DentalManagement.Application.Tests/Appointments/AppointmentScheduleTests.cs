using DentalManagement.Application.Appointments;
using DentalManagement.Domain.Doctors;
using Xunit;

namespace DentalManagement.Application.Tests.Appointments;

public sealed class AppointmentScheduleTests
{
    private static readonly Guid Clinic = Guid.NewGuid();

    [Theory]
    [InlineData(1, 0, 1, 30, true)]
    [InlineData(0, 59, 1, 29, false)]
    [InlineData(4, 30, 5, 0, true)]
    [InlineData(4, 31, 5, 1, false)]
    public void MondayShiftUsesVietnamTimeAndChecksBothEndpoints(
        int startHour, int startMinute, int endHour, int endMinute, bool expected)
    {
        var doctor = new Doctor(Guid.NewGuid(), Guid.NewGuid(), "QA-LICENSE", Clinic);
        doctor.AddWorkSchedule(WorkScheduleItem.Create(Clinic, 2, "08:00", "12:00"));
        var start = new DateTimeOffset(2026, 11, 30, startHour, startMinute, 0, TimeSpan.Zero);
        var end = new DateTimeOffset(2026, 11, 30, endHour, endMinute, 0, TimeSpan.Zero);

        Assert.Equal(expected, AppointmentSchedule.Covers(doctor, Clinic, start, end));
    }

    [Fact]
    public void MissingEndUsesDefaultDurationAndIgnoresInactiveOrOtherClinicShifts()
    {
        var doctor = new Doctor(Guid.NewGuid(), Guid.NewGuid(), "QA-LICENSE", Clinic);
        doctor.AddWorkSchedule(WorkScheduleItem.Create(null, 1, "08:00", "12:00"));
        var otherClinic = Guid.NewGuid();
        doctor.AddWorkSchedule(WorkScheduleItem.Create(otherClinic, 1, "13:00", "14:00", isActive: false));
        var sunday = new DateTimeOffset(2026, 11, 29, 4, 30, 0, TimeSpan.Zero);

        Assert.True(AppointmentSchedule.Covers(doctor, Clinic, sunday, null));
        Assert.False(AppointmentSchedule.Covers(doctor, Clinic, sunday.AddMinutes(1), null));
        Assert.False(AppointmentSchedule.Covers(doctor, otherClinic, sunday, null));
        Assert.False(AppointmentSchedule.Covers(doctor, otherClinic, sunday.AddHours(2), null));
    }
}
