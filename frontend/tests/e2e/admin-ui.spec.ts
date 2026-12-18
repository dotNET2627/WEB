import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const clinic = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Nha khoa Trung tâm",
  address: "12 Nguyễn Huệ, Quận 1",
  phoneNumber: "028 3822 1999",
  email: "hello@dentalcare.vn",
  description: "Chi nhánh trung tâm",
  openingHours: { monday: "08:00 - 20:00" },
  logo: null,
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-12-12T08:00:00Z"
};

const adminUser = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  email: "admin@clinic.vn",
  fullName: "Quản trị viên",
  activeClinicId: clinic.id,
  roles: ["SuperAdmin"],
  permissions: [
    "reports.view",
    "clinics.read",
    "clinics.create",
    "clinics.update",
    "patients.read",
    "patients.create",
    "patients.verify",
    "appointments.read",
    "settings.manage"
  ],
  assignedClinicIds: []
};

const branches = [
  {
    clinicId: clinic.id,
    clinicName: clinic.name,
    isActive: true,
    appointments: { Pending: 3, Confirmed: 2, CheckedIn: 1, InProgress: 2, Completed: 7, Cancelled: 1, NoShow: 0 },
    totalAppointments: 16,
    totalCollected: 12_500_000,
    completedVisits: 7,
    cancelledAppointments: 1,
    noShowAppointments: 0,
    inProgress: 2,
    lowStockItems: 3,
    expiringBatches: 1,
    outstandingAmount: 2_000_000
  },
  {
    clinicId: "22222222-2222-2222-2222-222222222222",
    clinicName: "Nha khoa Cầu Giấy",
    isActive: false,
    appointments: { Pending: 1, Confirmed: 0, CheckedIn: 0, InProgress: 0, Completed: 2, Cancelled: 0, NoShow: 0 },
    totalAppointments: 3,
    totalCollected: 3_000_000,
    completedVisits: 2,
    cancelledAppointments: 0,
    noShowAppointments: 0,
    inProgress: 0,
    lowStockItems: 0,
    expiringBatches: 0,
    outstandingAmount: 500_000
  }
];

const dashboardOverview = (from: string, to: string) => ({
  from,
  to,
  updatedAt: "2026-12-12T08:30:00Z",
  totals: {
    totalAppointments: 19,
    completedVisits: 9,
    cancelledAppointments: 1,
    noShowAppointments: 0,
    inProgress: 2,
    totalCollected: 15_500_000,
    outstandingAmount: 2_500_000,
    lowStockItems: 3,
    expiringBatches: 1,
    activeClinics: 1,
    totalClinics: 2
  },
  previousTotals: {
    totalAppointments: 10,
    completedVisits: 4,
    cancelledAppointments: 2,
    noShowAppointments: 1,
    totalCollected: 10_000_000
  },
  branches,
  trend: [{
    dateKey: to,
    appointments: 19,
    completedVisits: 9,
    cancelledVisits: 1,
    noShowVisits: 0,
    totalCollected: 15_500_000
  }]
});

const staffAccount = {
  id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  email: "receptionist@clinic.vn",
  fullName: "Lễ tân Trung tâm",
  isActive: true,
  lockoutEnd: null,
  defaultClinicId: clinic.id,
  assignments: [{ roleId: "role-receptionist", clinicId: clinic.id }],
  isSystemAccount: false
};

const roles = [
  {
    id: "role-doctor",
    name: "Doctor",
    description: "Bác sĩ điều trị",
    isSystem: true,
    permissions: ["patients.read", "patients.verify", "appointments.read"]
  },
  {
    id: "role-receptionist",
    name: "Receptionist",
    description: "Lễ tân phòng khám",
    isSystem: true,
    permissions: ["patients.read", "patients.create", "patients.verify"]
  },
  {
    id: "role-assistant",
    name: "Assistant",
    description: "Trợ lý phòng khám",
    isSystem: false,
    permissions: ["patients.read"]
  }
];

const permissions = [
  "patients.read",
  "patients.create",
  "patients.verify",
  "appointments.read",
  "invoices.read",
  "settings.manage"
];

const auditEntry = {
  id: "audit-1",
  occurredAt: "2026-12-12T08:30:00Z",
  actorId: adminUser.id,
  ipAddress: "127.0.0.1",
  operation: "patient.verify",
  entity: "patient",
  entityId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  clinicId: clinic.id,
  reason: "Xác minh hồ sơ",
  before: null,
  after: "{\"status\":\"Verified\"}"
};

async function mockAdminApi(page: Page) {
  await page.route("**/api/v1/auth/refresh-token", (route) =>
    route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } }));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: adminUser }));
  await page.route("**/api/v1/auth/revoke-token", (route) => route.fulfill({ status: 204 }));

  await page.route("**/api/v1/admin/dashboard/overview?*", (route) => {
    const url = new URL(route.request().url());
    const from = url.searchParams.get("from") ?? "2026-12-06";
    const to = url.searchParams.get("to") ?? "2026-12-12";
    return route.fulfill({ json: dashboardOverview(from, to) });
  });
  await page.route("**/api/v1/admin/users?*", (route) => route.fulfill({
    json: { items: [staffAccount], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 }
  }));
  await page.route("**/api/v1/admin/roles", (route) => route.fulfill({ json: { roles, permissions } }));
  await page.route("**/api/v1/admin/staff-clinics", (route) => route.fulfill({ json: [clinic] }));
  await page.route("**/api/v1/admin/audit-logs/security-alerts", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/admin/audit-logs?*", (route) => route.fulfill({
    json: { items: [auditEntry], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 }
  }));
  await page.route("**/api/v1/clinics?*", (route) => route.fulfill({
    json: { items: [clinic], totalCount: 1, page: 1, pageSize: 20 }
  }));
  await page.route("**/api/v1/clinics/*", (route) => route.fulfill({ json: clinic }));
}

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  await mockAdminApi(page);
});

test("Admin shell và dashboard dùng ngôn ngữ quản trị mới", async ({ page }) => {
  await page.goto("/admin/dashboard");
  const nav = page.getByRole("navigation", { name: "Danh mục quản trị" });
  await expect(nav).toBeVisible();
  await expect(nav.getByText("Giám sát", { exact: true })).toBeVisible();
  await expect(nav.getByText("Quản trị", { exact: true })).toBeVisible();
  await expect(nav.getByText("Hệ thống", { exact: true })).toBeVisible();
  await expect(page.getByText("Toàn chuỗi", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tổng quan toàn chuỗi" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Thực thu", exact: true })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: clinic.name, exact: true })).toBeVisible();
});

test("Users dùng bảng, filter và drawer tạo tài khoản", async ({ page }) => {
  await page.goto("/admin/users");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByText("Lễ tân Trung tâm")).toBeVisible();
  await page.getByRole("button", { name: "Thêm nhân viên" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Tạo tài khoản nhân sự" })).toBeVisible();
});

test("Roles hiện permission matrix bằng nhãn tiếng Việt", async ({ page }) => {
  await page.goto("/admin/roles");
  await expect(page.getByText("Danh sách vai trò")).toBeVisible();
  await expect(page.getByText("Tạo hồ sơ bệnh nhân")).toBeVisible();
  await expect(page.getByText("Vai trò hệ thống").first()).toBeVisible();
});

test("Audit dùng bảng, cảnh báo và xuất CSV", async ({ page }) => {
  await page.goto("/admin/audit-logs");
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Xác minh hồ sơ bệnh nhân", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất CSV" })).toBeVisible();
  await page.getByRole("row", { name: /Xác minh hồ sơ bệnh nhân/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("Clinics hiển thị dữ liệu thật từ API, không mock", async ({ page }) => {
  await page.goto("/admin/clinics");
  await expect(page.getByRole("cell", { name: new RegExp(clinic.name) })).toBeVisible();
  await expect(page.getByText("DentalCare Central")).toHaveCount(0);
  await expect(page.getByText("Enterprise")).toHaveCount(0);
});

test("Clinics tạo mới và ngừng hoạt động gửi đúng API", async ({ page }) => {
  let created: Record<string, unknown> | undefined;
  let updated: Record<string, unknown> | undefined;
  await page.route("**/api/v1/clinics", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    created = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 201, json: clinic });
  });
  await page.route("**/api/v1/clinics/*", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    updated = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ json: clinic });
  });

  await page.goto("/admin/clinics");
  const statusFilter = page.locator('select[name="activeOnly"]');
  const filterRequest = page.waitForRequest((request) => request.url().includes("activeOnly=false"));
  await statusFilter.selectOption("false");
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  await filterRequest;
  await page.getByRole("button", { name: "Xóa lọc", exact: true }).click();
  await expect(statusFilter).toHaveValue("");

  await page.getByRole("button", { name: "Thêm chi nhánh", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel(/Tên chi nhánh/).fill("Nha khoa Mới");
  await drawer.getByLabel(/Địa chỉ/).fill("1 Lê Lợi, Quận 1");
  await drawer.getByLabel("Email đăng nhập").fill("branch@example.test");
  const password = drawer.getByLabel("Mật khẩu", { exact: true });
  await password.fill("Branch-example-123");
  await expect(password).toHaveAttribute("type", "password");
  await drawer.getByRole("button", { name: "Hiện mật khẩu" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await drawer.getByRole("button", { name: "Ẩn mật khẩu" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await drawer.getByRole("button", { name: "Tạo chi nhánh", exact: true }).click();
  await expect(page.getByText("Đã tạo chi nhánh.", { exact: true })).toBeVisible();
  expect(created).toMatchObject({ name: "Nha khoa Mới", address: "1 Lê Lợi, Quận 1" });

  await page.getByRole("button", { name: "Ngừng hoạt động", exact: true }).click();
  const confirm = page.getByRole("dialog");
  await confirm.getByRole("button", { name: "Ngừng hoạt động", exact: true }).click();
  await expect(page.getByText("Đã ngừng hoạt động chi nhánh.", { exact: true })).toBeVisible();
  expect(updated).toMatchObject({ name: clinic.name, isActive: false });
});

test("Users tạo tài khoản gửi đúng API và mật khẩu quản trị", async ({ page }) => {
  let created: Record<string, unknown> | undefined;
  let headers: Record<string, string> | undefined;
  await page.route("**/api/v1/admin/users", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    created = route.request().postDataJSON() as Record<string, unknown>;
    headers = route.request().headers();
    await route.fulfill({ status: 201, json: { id: "new-user" } });
  });

  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Thêm nhân viên", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel("Họ và tên", { exact: true }).fill("Lễ tân Mới");
  await drawer.getByLabel("Email nhân viên", { exact: true }).fill("moi@clinic.vn");
  await drawer.getByLabel("Mật khẩu ban đầu", { exact: true }).fill("Password12345");
  await drawer.getByLabel("Chi nhánh", { exact: true }).selectOption(clinic.id);
  await drawer.getByLabel("Vai trò", { exact: true }).selectOption("role-receptionist");
  await drawer.getByLabel("Chi nhánh mặc định", { exact: true }).selectOption(clinic.id);
  await drawer.getByLabel("Lý do thay đổi", { exact: true }).fill("Tạo nhân sự mới");
  await drawer.getByLabel("Mật khẩu quản trị", { exact: true }).fill("admin-secret");
  await drawer.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();

  await expect(page.getByText("Đã tạo tài khoản nhân sự.", { exact: true })).toBeVisible();
  expect(created).toMatchObject({
    fullName: "Lễ tân Mới",
    email: "moi@clinic.vn",
    defaultClinicId: clinic.id,
    assignments: [{ roleId: "role-receptionist", clinicId: clinic.id }],
    reason: "Tạo nhân sự mới"
  });
  expect(headers?.["x-admin-password"]).toBe("admin-secret");
});

test("Users chỉnh sửa hồ sơ từ menu nhân viên", async ({ page }) => {
  let profile: Record<string, unknown> | undefined;
  await page.route("**/api/v1/admin/users/*/profile", async route => {
    expect(route.request().method()).toBe("PUT");
    profile = route.request().postDataJSON();
    await route.fulfill({ status: 204 });
  });
  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Thao tác với " + staffAccount.fullName }).click();
  await page.getByRole("button", { name: "Chỉnh sửa", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByLabel("Họ và tên")).toHaveValue(staffAccount.fullName);
  await drawer.getByLabel("Số điện thoại").fill("0900000000");
  await drawer.getByLabel("Địa chỉ").fill("Địa chỉ kiểm thử");
  await drawer.getByLabel(/Lý do thay đổi/).fill("Cập nhật liên hệ");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await drawer.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText("Đã lưu thông tin nhân viên.")).toBeVisible();
  expect(profile).toMatchObject({ fullName: staffAccount.fullName, phone: "0900000000", address: "Địa chỉ kiểm thử" });
});

test("Users vô hiệu hóa tài khoản gửi đúng API", async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  await page.route("**/api/v1/admin/users/*/toggle-status", async (route) => {
    body = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 204 });
  });

  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Thao tác với " + staffAccount.fullName }).click();
  await page.getByRole("button", { name: "Cấm truy cập", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Lý do thay đổi/).fill("Nhân sự nghỉ việc");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Vô hiệu hóa", exact: true }).click();

  await expect(page.getByText("Đã cập nhật trạng thái tài khoản.", { exact: true })).toBeVisible();
  expect(body).toEqual({ isActive: false, reason: "Nhân sự nghỉ việc" });
});

test("Roles lưu permission matrix qua API", async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  await page.route("**/api/v1/admin/roles/*/permissions", async (route) => {
    body = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 204 });
  });

  await page.goto("/admin/roles");
  await page.getByRole("button", { name: /Trợ lý phòng khám/ }).click();
  await page.getByLabel("Tạo hồ sơ bệnh nhân", { exact: true }).check();
  await page.getByLabel("Lý do thay đổi", { exact: true }).fill("Bổ sung quyền tạo hồ sơ");
  await page.getByLabel("Mật khẩu quản trị", { exact: true }).fill("admin-secret");
  await page.getByRole("button", { name: "Lưu quyền hạn", exact: true }).click();

  await expect(page.getByText("Đã lưu quyền hạn của vai trò.", { exact: true })).toBeVisible();
  expect(body).toMatchObject({
    permissions: expect.arrayContaining(["patients.read", "patients.create"]),
    reason: "Bổ sung quyền tạo hồ sơ"
  });
});

test("Audit xuất CSV gửi mật khẩu quản trị", async ({ page }) => {
  let headers: Record<string, string> | undefined;
  await page.route("**/api/v1/admin/audit-logs/export", async (route) => {
    headers = route.request().headers();
    await route.fulfill({ body: "id,operation\n1,patient.verify", headers: { "Content-Type": "text/csv" } });
  });

  await page.goto("/admin/audit-logs");
  await page.getByRole("button", { name: "Xuất CSV", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Tải tệp CSV", exact: true }).click();

  await expect(page.getByText("Đã xuất nhật ký kiểm toán.", { exact: true })).toBeVisible();
  expect(headers?.["x-admin-password"]).toBe("admin-secret");
});

test("Settings chỉ còn preference thật, không cấu hình server giả", async ({ page }) => {
  await page.goto("/admin/settings");
  await expect(page.getByRole("heading", { name: "Thiết lập quản trị" })).toBeVisible();
  await expect(page.getByText(clinic.name, { exact: true })).toBeVisible();
  await expect(page.getByText(/JWT|MongoDB|Maintenance/i)).toHaveCount(0);
  await expect(page.getByLabel("Gọn (36px)")).toBeVisible();
  await page.getByLabel("Gọn (36px)").check();
  await page.getByRole("button", { name: "Lưu thiết lập" }).click();
  await page.reload();
  await expect(page.getByLabel("Gọn (36px)")).toBeChecked();
});

test("Mobile menu mở được danh mục quản trị", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/dashboard");
  await page.getByRole("button", { name: "Mở danh mục quản trị" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link", { name: "Nhân sự" }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
});

test("Admin login hiển thị đúng và không vi phạm axe", async ({ page }) => {
  await page.context().clearCookies();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/login");
  await expect(page.getByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
  if (process.env.ADMIN_SHOTS) {
    await page.screenshot({ path: "test-results/admin-shots/login-390.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: "test-results/admin-shots/login-1440.png", fullPage: true });
  }
});

test("Capture admin screenshots when requested", async ({ page, baseURL }) => {
  test.skip(!process.env.ADMIN_SHOTS, "Set ADMIN_SHOTS=1 to capture review screenshots.");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const path of ["dashboard", "users", "roles", "audit-logs", "clinics", "settings"]) {
      await page.goto(`/admin/${path}`);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `test-results/admin-shots/${path}-${width}.png`, fullPage: true });
    }
    await page.context().clearCookies();
    await page.goto("/admin/login");
    await page.screenshot({ path: `test-results/admin-shots/login-${width}.png`, fullPage: true });
    await page.context().addCookies([
      { name: "auth_session", value: "1", url: baseURL! },
      { name: "auth_role", value: "superadmin", url: baseURL! }
    ]);
  }
});

test("Admin không tràn ngang và không vi phạm axe ở 390px và 1440px", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["dashboard", "users", "roles", "audit-logs", "clinics", "settings"]) {
      await page.goto(`/admin/${path}`);
      await page.waitForTimeout(400);
      const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(scan.violations, `${path} @ ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} @ ${width}`).toBe(width);
    }
  }
});
