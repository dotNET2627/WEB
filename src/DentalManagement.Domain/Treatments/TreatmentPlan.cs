using DentalManagement.Domain.Common;

namespace DentalManagement.Domain.Treatments;

/// <summary>
/// Đại diện cho một phác đồ / kế hoạch điều trị dài hạn của bệnh nhân.
/// </summary>
public sealed class TreatmentPlan : AuditableEntity
{
    public TreatmentPlan(
        Guid id,
        Guid patientId,
        Guid clinicId,
        string name,
        decimal estimatedCost,
        DateTimeOffset startDate,
        DateTimeOffset? endDate = null,
        Guid? doctorId = null,
        string? notes = null,
        string? assistantName = null)
        : base(id)
    {
        if (patientId == Guid.Empty)
        {
            throw new ArgumentException("PatientId không được để trống.", nameof(patientId));
        }

        if (clinicId == Guid.Empty)
        {
            throw new ArgumentException("ClinicId không được để trống.", nameof(clinicId));
        }

        if (string.IsNullOrWhiteSpace(name))
        {
            throw new ArgumentException("Tên phác đồ điều trị không được để trống.", nameof(name));
        }

        if (estimatedCost < 0)
        {
            throw new ArgumentException("Chi phí dự kiến không được là số âm.", nameof(estimatedCost));
        }

        if (endDate is not null && endDate < startDate)
        {
            throw new ArgumentException("Ngày kết thúc dự kiến không thể trước ngày bắt đầu.", nameof(endDate));
        }

        PatientId = patientId;
        ClinicId = clinicId;
        DoctorId = doctorId;
        AssistantName = NormalizeAssistant(assistantName);
        Name = name.Trim();
        EstimatedCost = estimatedCost;
        StartDate = startDate;
        EndDate = endDate;
        Notes = notes?.Trim();
        Status = TreatmentPlanStatus.InProgress;

        // Khởi tạo các giá trị tài chính dự toán
        TotalOriginalCost = 0;
        DiscountAmount = 0;
        FinalAmount = 0;
    }

    public Guid PatientId { get; private set; }
    public Guid ClinicId { get; private set; }
    public Guid? DoctorId { get; private set; }
    public string? AssistantName { get; private set; }

    private static string? NormalizeAssistant(string? name) =>
        string.IsNullOrWhiteSpace(name) ? null : name.Trim();
    public string Name { get; private set; }
    public decimal EstimatedCost { get; private set; }
    public DateTimeOffset StartDate { get; private set; }
    public DateTimeOffset? EndDate { get; private set; }
    public TreatmentPlanStatus Status { get; private set; }
    public string? Notes { get; private set; }

    // Các trường tài chính & khuyến mãi tự động
    public decimal TotalOriginalCost { get; private set; }
    public Guid? DiscountPromoId { get; private set; }
    public string? PromotionCode { get; private set; }
    public decimal DiscountAmount { get; private set; }
    public decimal FinalAmount { get; private set; }

    // Chữ ký cam kết của bệnh nhân và bác sĩ
    public string? PatientSignatureBase64 { get; private set; }
    public DateTimeOffset? PatientSignedAt { get; private set; }
    public string? DoctorSignatureBase64 { get; private set; }
    public DateTimeOffset? DoctorSignedAt { get; private set; }
    public string? ConsentNotes { get; private set; }

    public void UpdateDetails(
        string name,
        decimal estimatedCost,
        DateTimeOffset startDate,
        DateTimeOffset? endDate,
        Guid? doctorId,
        string? notes,
        string? assistantName = null)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            throw new ArgumentException("Tên phác đồ điều trị không được để trống.", nameof(name));
        }

        if (estimatedCost < 0)
        {
            throw new ArgumentException("Chi phí dự kiến không được là số âm.", nameof(estimatedCost));
        }

        if (endDate is not null && endDate < startDate)
        {
            throw new ArgumentException("Ngày kết thúc dự kiến không thể trước ngày bắt đầu.", nameof(endDate));
        }

        Name = name.Trim();
        EstimatedCost = estimatedCost;
        StartDate = startDate;
        EndDate = endDate;
        DoctorId = doctorId;
        if (assistantName is not null) AssistantName = NormalizeAssistant(assistantName);
        Notes = notes?.Trim();
        Touch();
    }

    public void ChangeStatus(TreatmentPlanStatus newStatus)
    {
        Status = newStatus;
        Touch();
    }

    /// <summary>
    /// Cập nhật tổng chi phí gốc tổng hợp từ các hạng mục điều trị (TreatmentSteps)
    /// và tự động tính lại FinalAmount tương ứng với số tiền giảm giá hiện tại.
    /// </summary>
    public void RecalculateTotalCost(decimal totalOriginalCost, decimal newDiscountAmount)
    {
        if (totalOriginalCost < 0)
        {
            throw new ArgumentException("Tổng chi phí gốc không được âm.", nameof(totalOriginalCost));
        }

        if (newDiscountAmount < 0)
        {
            throw new ArgumentException("Số tiền giảm giá không được âm.", nameof(newDiscountAmount));
        }

        TotalOriginalCost = totalOriginalCost;
        DiscountAmount = Math.Min(newDiscountAmount, TotalOriginalCost);
        FinalAmount = Math.Max(0, TotalOriginalCost - DiscountAmount);
        Touch();
    }

    /// <summary>
    /// Áp dụng chương trình khuyến mãi vào phác đồ điều trị.
    /// </summary>
    public void ApplyPromotion(string promoCode, Guid promoId, decimal discountAmount)
    {
        if (string.IsNullOrWhiteSpace(promoCode))
        {
            throw new ArgumentException("Mã khuyến mãi không được để trống.", nameof(promoCode));
        }

        if (promoId == Guid.Empty)
        {
            throw new ArgumentException("Mã chương trình khuyến mãi không hợp lệ.", nameof(promoId));
        }

        if (discountAmount < 0)
        {
            throw new ArgumentException("Số tiền giảm giá không được âm.", nameof(discountAmount));
        }

        PromotionCode = promoCode.Trim().ToUpperInvariant();
        DiscountPromoId = promoId;
        DiscountAmount = Math.Min(discountAmount, TotalOriginalCost);
        FinalAmount = Math.Max(0, TotalOriginalCost - DiscountAmount);
        Touch();
    }

    /// <summary>
    /// Gỡ bỏ mã khuyến mãi đang áp dụng khỏi phác đồ điều trị.
    /// </summary>
    public void RemovePromotion()
    {
        PromotionCode = null;
        DiscountPromoId = null;
        DiscountAmount = 0;
        FinalAmount = TotalOriginalCost;
        Touch();
    }

    /// <summary>
    /// Ghi nhận chữ ký cam kết của bệnh nhân.
    /// </summary>
    public void SignByPatient(string signatureBase64, DateTimeOffset signedAt, string? consentNotes = null)
    {
        if (string.IsNullOrWhiteSpace(signatureBase64))
        {
            throw new ArgumentException("Chữ ký bệnh nhân không được để trống.", nameof(signatureBase64));
        }

        PatientSignatureBase64 = signatureBase64.Trim();
        PatientSignedAt = signedAt;
        if (!string.IsNullOrWhiteSpace(consentNotes))
        {
            ConsentNotes = consentNotes.Trim();
        }
        Touch();
    }

    /// <summary>
    /// Ghi nhận chữ ký xác nhận của bác sĩ điều trị.
    /// </summary>
    public void SignByDoctor(string signatureBase64, DateTimeOffset signedAt)
    {
        if (string.IsNullOrWhiteSpace(signatureBase64))
        {
            throw new ArgumentException("Chữ ký bác sĩ không được để trống.", nameof(signatureBase64));
        }

        DoctorSignatureBase64 = signatureBase64.Trim();
        DoctorSignedAt = signedAt;
        Touch();
    }

    public static TreatmentPlan Rehydrate(
        Guid id,
        Guid patientId,
        Guid clinicId,
        string name,
        decimal estimatedCost,
        DateTimeOffset startDate,
        DateTimeOffset? endDate,
        Guid? doctorId,
        TreatmentPlanStatus status,
        string? notes,
        decimal totalOriginalCost,
        Guid? discountPromoId,
        string? promotionCode,
        decimal discountAmount,
        decimal finalAmount,
        DateTimeOffset createdAt,
        DateTimeOffset updatedAt,
        string? patientSignatureBase64 = null,
        DateTimeOffset? patientSignedAt = null,
        string? doctorSignatureBase64 = null,
        DateTimeOffset? doctorSignedAt = null,
        string? consentNotes = null,
        string? assistantName = null)
    {
        var plan = new TreatmentPlan(
            id,
            patientId,
            clinicId,
            name,
            estimatedCost,
            startDate,
            endDate,
            doctorId,
            notes,
            assistantName)
        {
            Status = status,
            TotalOriginalCost = totalOriginalCost,
            DiscountPromoId = discountPromoId,
            PromotionCode = promotionCode,
            DiscountAmount = discountAmount,
            FinalAmount = finalAmount,
            PatientSignatureBase64 = patientSignatureBase64,
            PatientSignedAt = patientSignedAt,
            DoctorSignatureBase64 = doctorSignatureBase64,
            DoctorSignedAt = doctorSignedAt,
            ConsentNotes = consentNotes
        };
        plan.SetAuditDates(createdAt, updatedAt);
        return plan;
    }
}
