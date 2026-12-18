import assert from "node:assert/strict";
import test from "node:test";
import { formatAuditChanges } from "../../src/lib/audit-format.ts";

const clinicId = "e167a8c6-7001-4dcb-8c29-32a2d1fddef4";
const roleId = "08b440c6-a9b0-4522-8c00-e6c5047dc30a";
const receptionistId = "bf7d2c3e-07a8-42a5-9eeb-dcd1da1689ff";
const context = {
  roleName: (id) => ({ [roleId]: "Doctor", [receptionistId]: "Receptionist" })[id],
  clinicName: (id) => (id === clinicId ? "Nha khoa Trung tâm" : undefined),
  permissionLabel: (key) => ({ "patients.read": "Xem hồ sơ bệnh nhân", "audit.read": "Xem nhật ký chi nhánh" })[key] ?? key
};

test("Định dạng thay đổi vai trò thành thông tin đọc được", () => {
  const rows = formatAuditChanges(null, JSON.stringify({
    Name: "quan-li",
    Description: "Quản lí chi nhánh",
    Permissions: ["patients.read", "audit.read"]
  }), "role.update", context);

  assert.equal(rows.find((row) => row.label === "Tên vai trò")?.after, "quan-li");
  assert.equal(rows.find((row) => row.label === "Mô tả")?.after, "Quản lí chi nhánh");
  assert.equal(rows.find((row) => row.label === "Quyền hạn")?.after, "Xem hồ sơ bệnh nhân, Xem nhật ký chi nhánh");
  assert.ok(rows.every((row) => !row.after.includes("{") && !row.after.includes("[")));
});

test("Định dạng thay đổi nhân sự với tên vai trò và chi nhánh", () => {
  const before = JSON.stringify({
    IsActive: true,
    AccessFailedCount: 0,
    LockoutEnd: null,
    DefaultClinicId: clinicId,
    Assignments: [{ RoleId: roleId, ClinicId: clinicId }]
  });
  const after = JSON.stringify({
    IsActive: false,
    AccessFailedCount: 0,
    LockoutEnd: null,
    DefaultClinicId: clinicId,
    Assignments: [{ RoleId: receptionistId, ClinicId: clinicId }]
  });

  const rows = formatAuditChanges(before, after, "staff.deactivate", context);

  assert.equal(rows.find((row) => row.label === "Trạng thái tài khoản")?.before, "Hoạt động");
  assert.equal(rows.find((row) => row.label === "Trạng thái tài khoản")?.after, "Vô hiệu hóa");
  assert.equal(rows.find((row) => row.label === "Phân công vai trò")?.before, "Doctor · Nha khoa Trung tâm");
  assert.equal(rows.find((row) => row.label === "Phân công vai trò")?.after, "Receptionist · Nha khoa Trung tâm");
  assert.ok(!rows.some((row) => row.label === "Số lần đăng nhập sai"));
  assert.ok(rows.every((row) => !row.before.includes(roleId) && !row.after.includes(clinicId)));
});

test("Đổi ngữ cảnh chi nhánh hiển thị tên chi nhánh", () => {
  const rows = formatAuditChanges(clinicId, "d81a9295-9e94-4349-a03e-6a812603f050", "auth.clinic_impersonated", {
    ...context,
    clinicName: (id) => id === clinicId ? "Nha khoa Trung tâm" : "Nha khoa Chi nhánh 2"
  });

  assert.deepEqual(rows, [{ label: "Chi nhánh", before: "Nha khoa Trung tâm", after: "Nha khoa Chi nhánh 2" }]);
});

test("Không có giá trị trước sau trả về rỗng", () => {
  assert.deepEqual(formatAuditChanges(null, null, "patient.read_detail", context), []);
});
