using DentalManagement.Api.Endpoints;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;

namespace DentalManagement.Api.Extensions;

public static class EndpointRouteBuilderExtensions
{
    public static IEndpointRouteBuilder MapApiEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
        endpoints.MapHealthChecks("/health", new HealthCheckOptions
        {
            Predicate = registration => registration.Tags.Contains("ready"),
            ResponseWriter = (context, report) => context.Response.WriteAsJsonAsync(new
            {
                status = report.Status.ToString().ToLowerInvariant(),
                service = "DentalManagement.Api"
            }, context.RequestAborted)
        });

        var api = endpoints.MapGroup("/api/v1");
        api.MapGet("/", () => Results.Ok(new
        {
            name = "Dental Management API",
            version = "v1"
        }));

        endpoints.MapAuthEndpoints();
        endpoints.MapDoctorEndpoints();
        endpoints.MapClinicEndpoints();
        endpoints.MapAppointmentEndpoints();
        endpoints.MapPatientEndpoints();
        endpoints.MapPatientPortalEndpoints();
        endpoints.MapPrescriptionEndpoints();
        endpoints.MapStaffAdministrationEndpoints();
        endpoints.MapPayrollEndpoints();
        endpoints.MapClinicStaffEndpoints();
        endpoints.MapAuditLogEndpoints();
        endpoints.MapMedicalImageEndpoints();
        endpoints.MapInventoryEndpoints();
        endpoints.MapStockDocumentEndpoints();
        endpoints.MapServiceEndpoints();
        endpoints.MapPromotionEndpoints();
        endpoints.MapTreatmentPlanEndpoints();
        endpoints.MapRecallEndpoints();
        endpoints.MapNotificationEndpoints();
        endpoints.MapAnalyticsEndpoints();
        endpoints.MapTreatmentStepEndpoints();
        endpoints.MapReceptionEndpoints();
        endpoints.MapInvoiceEndpoints();
        endpoints.MapTransferReconciliationEndpoints();
        endpoints.MapInsuranceClaimEndpoints();
        endpoints.MapReportEndpoints();
        endpoints.MapCashierShiftEndpoints();
        endpoints.MapExpenseEndpoints();

        // Demonstration of Dynamic Permission Policy
        api.MapGet("/patients-demo", () => Results.Ok(new[]
        {
            new { id = Guid.NewGuid(), fullName = "Nguyễn Văn A", patientCode = "BN001" },
            new { id = Guid.NewGuid(), fullName = "Trần Thị B", patientCode = "BN002" }
        }))
        .RequireAuthorization("patients.read")
        .WithTags("Patients");

        return endpoints;
    }
}