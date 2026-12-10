using DentalManagement.Application.Abstractions.Persistence;
using DentalManagement.Application.Common;
using DentalManagement.Domain.Common;
using DentalManagement.Domain.Notifications;
using DentalManagement.Domain.Recalls;
using DentalManagement.Domain.Treatments;

namespace DentalManagement.Application.Recalls.GenerateFollowUpRecall;

public sealed class GenerateFollowUpRecallHandler(
    ITreatmentStepRepository treatmentStepRepository,
    ITreatmentPlanRepository treatmentPlanRepository,
    IFollowUpRecallRepository recallRepository,
    INotificationRepository notificationRepository) : ICommandHandler<GenerateFollowUpRecallCommand, Result<Guid>>
{
    public async Task<Result<Guid>> Handle(GenerateFollowUpRecallCommand command, CancellationToken cancellationToken)
    {
        var step = await treatmentStepRepository.GetByIdAsync(command.TreatmentStepId, cancellationToken);
        if (step is null || step.ClinicId != command.ClinicId)
        {
            return Result<Guid>.Failure(new Error("treatment_step.not_found", "Không tìm thấy thủ thuật điều trị."));
        }

        if (step.Status != TreatmentStepStatus.Completed)
        {
            return Result<Guid>.Failure(new Error("treatment_step.not_completed", "Chỉ có thể sinh lịch tái khám cho thủ thuật đã hoàn thành."));
        }

        var existing = await recallRepository.GetByTreatmentStepIdAsync(command.ClinicId, step.Id, cancellationToken);
        if (existing is not null)
        {
            return Result<Guid>.Success(existing.Id);
        }

        var plan = await treatmentPlanRepository.GetByIdAsync(step.TreatmentPlanId, cancellationToken);
        if (plan is null || plan.ClinicId != command.ClinicId)
        {
            return Result<Guid>.Failure(new Error("treatment_plan.not_found", "Không tìm thấy phác đồ điều trị."));
        }

        var completedAt = step.UpdatedAt;
        var dueDate = completedAt.AddDays(command.IntervalDays);

        var recall = new FollowUpRecall(
            Guid.NewGuid(),
            command.ClinicId,
            plan.PatientId,
            step.DoctorId ?? plan.DoctorId,
            plan.Id,
            step.Id,
            step.Title,
            completedAt,
            dueDate,
            command.IntervalDays);

        await recallRepository.AddAsync(recall, cancellationToken);

        var notification = new Notification(
            Guid.NewGuid(),
            command.ClinicId,
            NotificationType.FollowUpRecallDue,
            "Lịch nhắc tái khám mới",
            $"Đã tạo lịch nhắc tái khám cho thủ thuật \"{step.Title}\" (dự kiến {dueDate.ToLocalTime():dd/MM/yyyy}).",
            "/recalls");

        await notificationRepository.AddAsync(notification, cancellationToken);
        return Result<Guid>.Success(recall.Id);
    }
}
