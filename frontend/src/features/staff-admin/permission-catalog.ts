export interface PermissionInfo {
  module: string;
  label: string;
  description?: string;
}

export const moduleLabels: Record<string, string> = {
  clinics: "Phòng khám & chi nhánh",
  doctors: "Bác sĩ",
  patients: "Bệnh nhân",
  appointments: "Lịch hẹn",
  reception: "Tiếp đón",
  invoices: "Hóa đơn & thu ngân",
  prescriptions: "Đơn thuốc",
  inventory: "Kho vật tư",
  insurance: "Bảo hiểm & bảo lãnh",
  shifts: "Ca thu ngân",
  expenses: "Chi phí & vận hành",
  reports: "Báo cáo",
  audit: "Nhật ký chi nhánh",
  settings: "Thiết lập hệ thống"
};

const moduleOrder = Object.keys(moduleLabels);

const catalog: Record<string, PermissionInfo> = {
  "clinics.read": { module: "clinics", label: "Xem chi nhánh" },
  "clinics.create": { module: "clinics", label: "Tạo chi nhánh" },
  "clinics.update": { module: "clinics", label: "Cập nhật chi nhánh" },
  "clinics.delete": { module: "clinics", label: "Xóa chi nhánh" },

  "doctors.read": { module: "doctors", label: "Xem bác sĩ" },
  "doctors.create": { module: "doctors", label: "Tạo bác sĩ" },
  "doctors.update": { module: "doctors", label: "Cập nhật bác sĩ" },
  "doctors.delete": { module: "doctors", label: "Xóa bác sĩ" },

  "patients.read": { module: "patients", label: "Xem hồ sơ bệnh nhân" },
  "patients.create": { module: "patients", label: "Tạo hồ sơ bệnh nhân" },
  "patients.update": { module: "patients", label: "Cập nhật hồ sơ bệnh nhân" },
  "patients.delete": { module: "patients", label: "Xóa hồ sơ bệnh nhân" },
  "patients.verify": { module: "patients", label: "Xác minh hồ sơ bệnh nhân" },
  "patients.portal.manage": { module: "patients", label: "Quản lý cổng bệnh nhân" },

  "appointments.read": { module: "appointments", label: "Xem lịch hẹn" },
  "appointments.create": { module: "appointments", label: "Tạo lịch hẹn" },
  "appointments.update": { module: "appointments", label: "Cập nhật lịch hẹn" },
  "appointments.confirm": { module: "appointments", label: "Xác nhận lịch hẹn" },
  "appointments.cancel": { module: "appointments", label: "Hủy lịch hẹn" },
  "appointments.checkin": { module: "appointments", label: "Check-in bệnh nhân" },
  "appointments.treat": { module: "appointments", label: "Khám và điều trị" },

  "reception.read": { module: "reception", label: "Xem hàng đợi tiếp đón" },

  "invoices.read": { module: "invoices", label: "Xem hóa đơn" },
  "invoices.create": { module: "invoices", label: "Tạo hóa đơn" },
  "invoices.pay": { module: "invoices", label: "Thu tiền" },
  "invoices.refund": { module: "invoices", label: "Hoàn tiền" },

  "prescriptions.read": { module: "prescriptions", label: "Xem đơn thuốc" },
  "prescriptions.create": { module: "prescriptions", label: "Kê đơn thuốc" },
  "prescriptions.dispense": { module: "prescriptions", label: "Cấp phát thuốc" },

  "inventory.read": { module: "inventory", label: "Xem kho vật tư" },
  "inventory.import": { module: "inventory", label: "Nhập kho" },
  "inventory.export": { module: "inventory", label: "Xuất kho" },
  "inventory.adjust": { module: "inventory", label: "Điều chỉnh tồn kho" },

  "insurance.read": { module: "insurance", label: "Xem hồ sơ bảo hiểm" },
  "insurance.create": { module: "insurance", label: "Tạo hồ sơ bảo hiểm" },
  "insurance.update": { module: "insurance", label: "Cập nhật hồ sơ bảo hiểm" },

  "shifts.read": { module: "shifts", label: "Xem ca thu ngân" },
  "shifts.manage": { module: "shifts", label: "Quản lý ca thu ngân" },

  "expenses.read": { module: "expenses", label: "Xem chi phí" },
  "expenses.create": { module: "expenses", label: "Tạo chi phí" },
  "expenses.update": { module: "expenses", label: "Cập nhật chi phí" },
  "expenses.delete": { module: "expenses", label: "Xóa chi phí" },

  "reports.view": { module: "reports", label: "Xem báo cáo" },
  "audit.read": { module: "audit", label: "Xem nhật ký chi nhánh" },
  "settings.manage": { module: "settings", label: "Quản lý thiết lập" }
};

export function describePermission(key: string): PermissionInfo {
  const known = catalog[key];
  if (known) return known;
  const moduleName = key.split(".")[0] ?? "other";
  return { module: moduleName, label: key };
}

export function groupPermissions(keys: string[]) {
  const groups = new Map<string, { key: string; label: string; description?: string }[]>();
  for (const key of [...new Set(keys)].sort()) {
    const info = describePermission(key);
    const items = groups.get(info.module) ?? [];
    items.push({ key, label: info.label, description: info.description });
    groups.set(info.module, items);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      const ai = moduleOrder.indexOf(a);
      const bi = moduleOrder.indexOf(b);
      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.localeCompare(b);
    })
    .map(([module, items]) => ({
      module,
      label: moduleLabels[module] ?? module,
      items: items.sort((a, b) => a.label.localeCompare(b.label))
    }));
}
