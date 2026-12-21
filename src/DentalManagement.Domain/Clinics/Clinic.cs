using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Clinics;

public sealed class Clinic : AuditableEntity
{
    public const int DefaultAppointmentSlotMinutes = 30;
    public const int MinAppointmentSlotMinutes = 10;
    public const int MaxAppointmentSlotMinutes = 120;

    public Clinic(
        Guid id,
        string name,
        string address,
        string? phoneNumber = null,
        string? email = null,
        string? description = null,
        IReadOnlyDictionary<string, string>? openingHours = null,
        string? logo = null,
        bool isActive = true,
        int appointmentSlotMinutes = DefaultAppointmentSlotMinutes)
        : base(id)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        ArgumentException.ThrowIfNullOrWhiteSpace(address);

        Name = name.Trim();
        Address = address.Trim();
        PhoneNumber = phoneNumber?.Trim();
        Email = email?.Trim().ToLowerInvariant();
        Description = description?.Trim();
        OpeningHours = openingHours;
        Logo = logo?.Trim();
        IsActive = isActive;
        AppointmentSlotMinutes = NormalizeSlotMinutes(appointmentSlotMinutes);
    }

    public string Name { get; private set; }
    public string Address { get; private set; }
    public string? PhoneNumber { get; private set; }
    public string? Email { get; private set; }
    public string? Description { get; private set; }
    public IReadOnlyDictionary<string, string>? OpeningHours { get; private set; }
    public string? Logo { get; private set; }
    public bool IsActive { get; private set; }
    public int AppointmentSlotMinutes { get; private set; }

    public static int NormalizeSlotMinutes(int minutes) =>
        minutes is < MinAppointmentSlotMinutes or > MaxAppointmentSlotMinutes
            ? throw new ArgumentOutOfRangeException(
                nameof(minutes),
                $"Thời lượng mỗi ca khám phải từ {MinAppointmentSlotMinutes} đến {MaxAppointmentSlotMinutes} phút.")
            : minutes;

    public void UpdateDetails(
        string name,
        string address,
        string? phoneNumber,
        string? email,
        string? description,
        IReadOnlyDictionary<string, string>? openingHours,
        string? logo,
        int? appointmentSlotMinutes = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        ArgumentException.ThrowIfNullOrWhiteSpace(address);

        Name = name.Trim();
        Address = address.Trim();
        PhoneNumber = phoneNumber?.Trim();
        Email = email?.Trim().ToLowerInvariant();
        Description = description?.Trim();
        OpeningHours = openingHours;
        Logo = logo?.Trim();
        if (appointmentSlotMinutes.HasValue)
        {
            AppointmentSlotMinutes = NormalizeSlotMinutes(appointmentSlotMinutes.Value);
        }
        Touch();
    }

    public void SetAppointmentSlotMinutes(int minutes)
    {
        AppointmentSlotMinutes = NormalizeSlotMinutes(minutes);
        Touch();
    }

    public void Deactivate()
    {
        IsActive = false;
        Touch();
    }

    public void Activate()
    {
        IsActive = true;
        Touch();
    }

    public static Clinic Rehydrate(
        Guid id,
        string name,
        string address,
        string? phoneNumber,
        string? email,
        string? description,
        IReadOnlyDictionary<string, string>? openingHours,
        string? logo,
        bool isActive,
        DateTimeOffset createdAt,
        DateTimeOffset updatedAt,
        int? appointmentSlotMinutes = null)
    {
        var slotMinutes = appointmentSlotMinutes is >= MinAppointmentSlotMinutes and <= MaxAppointmentSlotMinutes
            ? appointmentSlotMinutes.Value
            : DefaultAppointmentSlotMinutes;
        var clinic = new Clinic(id, name, address, phoneNumber, email, description, openingHours, logo, isActive, slotMinutes);
        clinic.SetAuditDates(createdAt, updatedAt);
        return clinic;
    }
}
