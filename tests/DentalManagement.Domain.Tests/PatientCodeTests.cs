using DentalManagement.Domain.Patients;
using Xunit;

namespace DentalManagement.Domain.Tests;

public sealed class PatientCodeTests
{
    [Theory]
    [InlineData(1, "BN-000001")]
    [InlineData(42, "BN-000042")]
    [InlineData(999999, "BN-999999")]
    public void Format_PadsToSixDigits(long sequence, string expected)
    {
        Assert.Equal(expected, PatientCode.Format(sequence));
    }

    [Fact]
    public void Format_RejectsNonPositiveSequence()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => PatientCode.Format(0));
    }
}
