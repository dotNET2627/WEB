export const auditOperationLabels: Record<string, string> = {
  "employee.create": "Thêm hồ sơ nhân viên",
  "employee.update": "Cập nhật hồ sơ nhân viên",
  "staff.create": "Tạo tài khoản",
  "staff.profile": "Chỉnh sửa thông tin nhân viên",
  "staff.assignments": "Đổi phân công",
  "staff.activate": "Kích hoạt tài khoản",
  "staff.deactivate": "Vô hiệu hóa tài khoản",
  "staff.unlock": "Mở khóa đăng nhập",
  "staff.change_password": "Đổi mật khẩu",
  "staff.clinic_roles": "Đổi vai trò tại chi nhánh",
  "staff.clinic_remove": "Gỡ khỏi chi nhánh",
  "payroll.salary_update": "Cập nhật lương",
  "payroll.bonus_create": "Thêm thưởng",
  "payroll.bonus_update": "Cập nhật thưởng",
  "payroll.bonus_approve": "Duyệt khoản thưởng",
  "payroll.bonus_pay": "Chi khoản thưởng",
  "payroll.bonus_void": "Hủy khoản thưởng",
  "payroll.period_generate": "Tạo bảng lương",
  "payroll.period_lock": "Khóa kỳ lương",
  "payroll.period_pay": "Chi lương kỳ",
  "role.create": "Tạo vai trò",
  "role.update": "Cập nhật vai trò",
  "role.delete": "Xóa vai trò",
  "role.permissions": "Đổi quyền vai trò",
  "invoice.refund": "Ghi nhận hoàn tiền",
  "receipt.allocate": "Phân bổ tiền thu",
  "receipt.update": "Sửa phiếu thu",
  "receipt.delete": "Xóa phiếu thu",
  "bank_transfer.receive": "Nhận giao dịch ngân hàng",
  "bank_transfer.resolve": "Xác nhận đối soát VietQR",
  "portal.demo_login": "Đăng nhập mẫu cổng bệnh nhân",
  "portal.invite": "Cấp mã cổng bệnh nhân",
  "portal.revoke": "Thu hồi quyền cổng bệnh nhân",
  "portal.lock": "Khóa tài khoản bệnh nhân",
  "portal.unlock": "Mở khóa tài khoản bệnh nhân",
  "portal.google_link": "Bệnh nhân liên kết tài khoản Google",
  "portal.otp_link": "Bệnh nhân liên kết số điện thoại",
  "portal.approve_email": "Duyệt email cổng bệnh nhân",
  "portal.profile_created": "Tạo hồ sơ cổng bệnh nhân",
  "portal.record_login": "Bệnh nhân tra cứu hồ sơ",
  "portal.email_invite": "Gửi mã cổng qua email",
  "portal.account_link": "Liên kết tài khoản cổng bệnh nhân",
  "portal.record_code": "Tra cứu hồ sơ bằng mã",
  "auth.login_failed": "Đăng nhập thất bại",
  "auth.clinic_impersonated": "Chuyển ngữ cảnh chi nhánh",
  "patient.create": "Tạo hồ sơ bệnh nhân",
  "patient.update": "Cập nhật hồ sơ bệnh nhân",
  "patient.read_detail": "Xem hồ sơ bệnh nhân",
  "patient.verify": "Xác minh hồ sơ bệnh nhân",
  "audit.export": "Xuất nhật ký kiểm toán",
  "service.import": "Nhập dịch vụ từ Excel",
  "service.export": "Xuất bảng giá dịch vụ",
  "treatment_plan.delete": "Xóa phác đồ điều trị",
  "treatment_progress.create": "Ghi nhận tiến độ điều trị",
  "treatment_progress.update": "Cập nhật tiến độ điều trị",
  "treatment_progress.delete": "Xóa tiến độ điều trị"
};

export function auditOperationLabel(operation: string): string {
  return auditOperationLabels[operation] ?? operation;
}

export const auditEntityLabels: Record<string, string> = {
  auditLogs: "Nhật ký kiểm toán",
  bank_transfer: "Giao dịch ngân hàng",
  bonus: "Khoản thưởng",
  clinic: "Chi nhánh",
  doctor: "Bác sĩ",
  employee: "Nhân viên",
  invoice: "Hóa đơn",
  patient: "Bệnh nhân",
  payroll_period: "Kỳ lương",
  receipt: "Phiếu thu",
  service: "Dịch vụ",
  role: "Vai trò",
  services: "Dịch vụ",
  staff: "Nhân sự",
  user: "Nhân sự",
  treatment_plan: "Phác đồ điều trị",
  treatment_progress: "Tiến độ điều trị"
};

export function auditEntityLabel(entity: string): string {
  return auditEntityLabels[entity] ?? entity;
}

export function auditActorDisplay(actorId: string, actorName: string | null, actorEmail: string | null) {
  if (actorId === "00000000-0000-0000-0000-000000000000")
    return { name: "Cổng bệnh nhân", detail: "Bệnh nhân tự thao tác" };
  if (actorName)
    return { name: actorName, detail: actorEmail ?? "" };
  return { name: "Không xác định", detail: `${actorId.slice(0, 8)}…` };
}
