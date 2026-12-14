using DentalManagement.Application.Treatments.Common;
using DentalManagement.Application.Treatments.CreateTreatmentPlan;
using DentalManagement.Domain.Treatments;
using DentalManagement.Infrastructure.Persistence.Mappings;
using Xunit;

namespace DentalManagement.Infrastructure.Tests;

public class TreatmentPlanMappingTests
{
    [Fact]
    public void AssistantRoundTrips_AndCanBeClearedWithoutChangingNotes()
    {
        var plan = new TreatmentPlan(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            "Kế hoạch mẫu", 500000, DateTimeOffset.UtcNow, notes: "Ghi chú", assistantName: "  An  ");
        var stored = TreatmentPlanDocumentMapper.ToDocument(plan);
        Assert.Equal("An", stored.AssistantName);
        var restored = TreatmentPlanDocumentMapper.ToDomain(stored);
        restored.UpdateDetails(plan.Name, plan.EstimatedCost, plan.StartDate, null, null, plan.Notes);
        Assert.Equal("An", TreatmentPlanDto.FromDomain(restored).AssistantName);
        restored.UpdateDetails(plan.Name, plan.EstimatedCost, plan.StartDate, null, null, plan.Notes, "  ");
        Assert.Null(TreatmentPlanDocumentMapper.ToDocument(restored).AssistantName);
        Assert.Equal("Ghi chú", restored.Notes);
    }

    [Fact]
    public void AssistantIsOptionalAndLimited()
    {
        var command = new CreateTreatmentPlanCommand(Guid.NewGuid(), Guid.NewGuid(), "Mẫu", 0,
            DateTimeOffset.UtcNow, null, null, null);
        var validator = new CreateTreatmentPlanValidator();
        Assert.True(validator.Validate(command).IsValid);
        Assert.False(validator.Validate(command with { AssistantName = new string('A', 121) }).IsValid);
    }
}
