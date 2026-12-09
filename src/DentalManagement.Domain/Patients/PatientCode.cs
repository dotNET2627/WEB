namespace DentalManagement.Domain.Patients;

/// <summary>Định dạng mã bệnh nhân toàn chuỗi, ví dụ <c>BN-000001</c>.</summary>
public static class PatientCode
{
    public static string Format(long sequence)
    {
        if (sequence <= 0)
            throw new ArgumentOutOfRangeException(nameof(sequence));

        return $"BN-{sequence:D6}";
    }
}
