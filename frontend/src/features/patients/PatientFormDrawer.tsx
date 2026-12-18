"use client";

import React, { useState, useEffect } from "react";
import { Drawer } from "@/components/ui/drawer";
import { FormField } from "@/components/ui/form-field";
import { validateVietnamesePhone } from "@/lib/phone-utils";
import { useAuth } from "@/hooks/useAuth";
import { doctorService } from "@/services/doctor-service";
import type { Doctor } from "@/types/doctor";
import type { PatientListItem, CreatePatientRequest, UpdatePatientRequest } from "@/types/patient";

interface PatientFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  patientToEdit?: PatientListItem | null;
  onSuccess: (patientId?: string) => void;
  onSubmitCreate: (data: CreatePatientRequest) => Promise<void>;
  onSubmitUpdate: (id: string, data: UpdatePatientRequest) => Promise<void>;
}

export function PatientFormDrawer({
  isOpen,
  onClose,
  patientToEdit,
  onSuccess,
  onSubmitCreate,
  onSubmitUpdate
}: PatientFormDrawerProps) {
  const isEditing = !!patientToEdit;
  const { hasPermission, user } = useAuth();
  const clinicId = user?.activeClinicId ?? undefined;
  const canAssignDoctor = hasPermission("doctors.read");
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [primaryDoctorId, setPrimaryDoctorId] = useState("");
  const [doctorError, setDoctorError] = useState("");
  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const canChangeEmail = !isEditing || hasPermission("patients.portal.manage");

  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState(""); // yyyy-MM-dd for input[type="date"]
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen || !canAssignDoctor || !clinicId) return;
    let current = true;
    setLoadingDoctors(true);
    setDoctors([]);
    setDoctorError("");
    async function loadDoctors() {
      const options: Doctor[] = [];
      for (let page = 1; current; page++) {
        const result = await doctorService.getDoctors({ clinicId, page, pageSize: 100 });
        options.push(...result.items);
        if (!result.items.length || options.length >= result.totalCount) break;
      }
      if (current) setDoctors(options.filter((doctor) => doctor.doctorName));
    }
    loadDoctors()
      .catch(() => { if (current) setDoctorError("Không tải được danh sách bác sĩ. Vui lòng mở lại biểu mẫu."); })
      .finally(() => { if (current) setLoadingDoctors(false); });
    return () => { current = false; };
  }, [isOpen, canAssignDoctor, clinicId]);

  useEffect(() => {
    setPrimaryDoctorId(patientToEdit?.primaryDoctorId ?? "");
    setEmail(patientToEdit?.email ?? "");
    if (patientToEdit) {
      setFullName(patientToEdit.fullName || "");
      setPhoneNumber(patientToEdit.phoneNumber || "");
      if (patientToEdit.dateOfBirth) {
        // Normalize to yyyy-MM-dd if it's ISO string
        const d = patientToEdit.dateOfBirth.split("T")[0];
        setDateOfBirth(d);
      } else {
        setDateOfBirth("");
      }
    } else {
      setFullName("");
      setPhoneNumber("");
      setDateOfBirth("");
    }
    setErrors({});
  }, [patientToEdit, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: Record<string, string> = {};

    // Validate Full Name
    const trimmedName = fullName.trim();
    if (!trimmedName) {
      newErrors.fullName = "Họ và tên bệnh nhân không được để trống.";
    } else if (trimmedName.length < 2) {
      newErrors.fullName = "Họ và tên bệnh nhân phải có ít nhất 2 ký tự.";
    }

    // Validate Phone Number if provided
    const trimmedPhone = phoneNumber.trim();
    if (trimmedPhone) {
      const phoneValidation = validateVietnamesePhone(trimmedPhone);
      if (!phoneValidation.isValid) {
        newErrors.phoneNumber = phoneValidation.errorMessage || "Số điện thoại chưa hợp lệ.";
      }
    }

    // Validate Date of Birth
    if (dateOfBirth) {
      const selectedDate = new Date(dateOfBirth);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (selectedDate > today) {
        newErrors.dateOfBirth = "Ngày sinh không được sau ngày hôm nay.";
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && patientToEdit) {
        const payload: UpdatePatientRequest = {
          fullName: trimmedName,
          ...(canAssignDoctor && primaryDoctorId !== (patientToEdit.primaryDoctorId ?? "")
            ? primaryDoctorId ? { primaryDoctorId } : { clearPrimaryDoctor: true }
            : {}),
          email: canChangeEmail && email.trim() !== (patientToEdit.email ?? "") ? email.trim() : undefined,
          phoneNumber: trimmedPhone || undefined,
          dateOfBirth: dateOfBirth || undefined
        };
        await onSubmitUpdate(patientToEdit.id, payload);
        onSuccess(patientToEdit.id);
      } else {
        const payload: CreatePatientRequest = {
          fullName: trimmedName,
          primaryDoctorId: canAssignDoctor && primaryDoctorId ? primaryDoctorId : undefined,
          email: email.trim() || undefined,
          phoneNumber: trimmedPhone || undefined,
          dateOfBirth: dateOfBirth || undefined
        };
        await onSubmitCreate(payload);
        onSuccess();
      }
      onClose();
    } catch {
      // Errors handled by caller or toast
    } finally {
      setIsSubmitting(false);
    }
  };

  const footer = (
    <>
      <button
        type="button"
        disabled={isSubmitting}
        onClick={onClose}
        className="px-4 py-2 border border-[var(--color-border)] rounded-[var(--radius)] text-[length:var(--text-sm)] font-medium text-[var(--color-text)] hover:bg-[var(--color-bg)] transition disabled:opacity-50 cursor-pointer"
      >
        Hủy bỏ
      </button>
      <button
        type="submit"
        form="patient-form"
        disabled={isSubmitting}
        className="px-5 py-2 rounded-[var(--radius)] bg-[var(--color-primary)] text-[var(--color-primary-contrast)] text-[length:var(--text-sm)] font-medium hover:bg-[var(--color-primary-hover)] transition disabled:opacity-50 cursor-pointer"
      >
        {isSubmitting ? "Đang lưu..." : isEditing ? "Lưu thay đổi" : "Thêm bệnh nhân"}
      </button>
    </>
  );

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Cập nhật hồ sơ bệnh nhân" : "Tiếp nhận hồ sơ bệnh nhân mới"}
      description={
        isEditing
          ? `Mã hồ sơ: ${patientToEdit?.patientCode || patientToEdit?.id?.slice(0, 8)}`
          : "Nhập thông tin hành chính của bệnh nhân để bắt đầu theo dõi điều trị."
      }
      footer={footer}
    >
      <form id="patient-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField
          label="Họ và tên bệnh nhân"
          required
          id="patient-fullname"
          error={errors.fullName}
          hint="Nhập đầy đủ họ tên có dấu, ví dụ: Nguyễn Văn An"
        >
          <input
            id="patient-fullname"
            type="text"
            autoComplete="off"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: "" }));
            }}
            placeholder="ví dụ: Nguyễn Văn An"
            className="w-full px-3 py-2 text-[length:var(--text-base)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)]"
          />
        </FormField>

        {isEditing && patientToEdit?.patientCode && (
          <p className="text-sm text-[var(--color-text-muted)]">
            Mã bệnh nhân: <span className="font-mono font-semibold text-[var(--color-text)]">{patientToEdit.patientCode}</span>
          </p>
        )}

        {canAssignDoctor && (
          <FormField label="Bác sĩ phụ trách chính" id="patient-primary-doctor" error={doctorError}
            hint={!loadingDoctors && !doctorError && !doctors.length ? "Chi nhánh này chưa có bác sĩ để chọn." : undefined}>
            <select id="patient-primary-doctor" className="ui-field w-full"
              value={primaryDoctorId} onChange={(event) => setPrimaryDoctorId(event.target.value)}
              disabled={loadingDoctors || !!doctorError || !clinicId}>
              <option value="">{loadingDoctors ? "Đang tải bác sĩ…" : "Chưa phân công"}</option>
              {patientToEdit?.primaryDoctorId && !doctors.some((d) => d.id === patientToEdit.primaryDoctorId) && (
                <option value={patientToEdit.primaryDoctorId} disabled>
                  {patientToEdit.primaryDoctorName || "Cần phân công lại"}
                </option>
              )}
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.doctorName}{doctor.specialty ? ` · ${doctor.specialty}` : ""}
                </option>
              ))}
            </select>
          </FormField>
        )}

        <FormField
          label="Số điện thoại di động"
          id="patient-phone"
          error={errors.phoneNumber}
          hint="10 chữ số, ví dụ: 0912345678"
        >
          <input
            id="patient-phone"
            type="tel"
            autoComplete="tel-national"
            value={phoneNumber}
            onChange={(e) => {
              setPhoneNumber(e.target.value);
              if (errors.phoneNumber) setErrors((prev) => ({ ...prev, phoneNumber: "" }));
            }}
            placeholder="0912 345 678"
            className="w-full px-3 py-2 text-[length:var(--text-base)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)]"
          />
        </FormField>

        <FormField label="Email" id="patient-email" hint={canChangeEmail
          ? "Kiểm tra đúng địa chỉ với bệnh nhân trước khi lưu. Mã đăng nhập sổ khám sẽ được gửi đến đây."
          : "Cần quyền quản lý cổng bệnh nhân để thay đổi email nhận mã."}>
          <input id="patient-email" type="email" disabled={!canChangeEmail} autoComplete="off" maxLength={254} value={email}
            onChange={(event) => setEmail(event.target.value)} placeholder="benhnhan@gmail.com" className="ui-field w-full" />
        </FormField>

        <FormField
          label="Ngày sinh"
          id="patient-dob"
          error={errors.dateOfBirth}
          hint="Định dạng ngày/tháng/năm"
        >
          <input
            id="patient-dob"
            type="date"
            max={new Date().toISOString().split("T")[0]}
            value={dateOfBirth}
            onChange={(e) => {
              setDateOfBirth(e.target.value);
              if (errors.dateOfBirth) setErrors((prev) => ({ ...prev, dateOfBirth: "" }));
            }}
            className="w-full px-3 py-2 text-[length:var(--text-base)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)]"
          />
        </FormField>
      </form>
    </Drawer>
  );
}
