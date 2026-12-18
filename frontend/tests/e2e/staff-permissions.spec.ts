import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const clinicId = "11111111-1111-1111-1111-111111111111";

const doctorUser = {
  id: "doc-user",
  email: "bs.minhtri@clinic.vn",
  fullName: "BS. Trần Minh Trí",
  activeClinicId: clinicId,
  roles: ["Doctor"],
  permissions: [
    "doctors.read",
    "clinics.read",
    "patients.read",
    "patients.update",
    "appointments.read",
    "appointments.create",
    "appointments.update",
    "appointments.treat",
    "prescriptions.read",
    "prescriptions.create",
    "patients.verify"
  ],
  assignedClinicIds: [clinicId]
};

const receptionistUser = {
  ...doctorUser,
  id: "reception-user",
  email: "letan@clinic.vn",
  fullName: "Lễ tân Trung tâm",
  roles: ["Receptionist"],
  permissions: [
    "doctors.read",
    "clinics.read",
    "patients.read",
    "patients.create",
    "patients.verify",
    "appointments.read",
    "appointments.create",
    "appointments.update",
    "appointments.confirm",
    "appointments.cancel",
    "appointments.checkin",
    "reception.read",
    "invoices.read",
    "invoices.create",
    "invoices.pay",
    "prescriptions.read",
    "prescriptions.dispense"
  ]
};

async function mockStaffApi(page: Page) {
  await page.route("**/api/v1/auth/refresh-token", (route) =>
    route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } }));
  await page.route("**/api/v1/auth/revoke-token", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: doctorUser }));
  await page.route("**/api/v1/appointments?*", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/reception/today?*", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/doctors?*", (route) =>
    route.fulfill({ json: { items: [], totalCount: 0, page: 1, pageSize: 50 } }));
  await page.route("**/api/v1/notifications?*", (route) =>
    route.fulfill({ json: { data: { items: [], unreadCount: 0 }, message: null } }));
  await page.route("**/api/v1/clinics?*", (route) =>
    route.fulfill({ json: { items: [], totalCount: 0, page: 1, pageSize: 20 } }));
}

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "doctor", url: baseURL! }
  ]);
  await mockStaffApi(page);
});

test("Bác sĩ vào /dashboard được chuyển tới lịch hẹn, không thấy mục thiếu quyền", async ({ page }) => {
  const receptionCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/reception/today")) receptionCalls.push(request.url());
  });

  await page.goto("/dental/dashboard");

  await expect(page).toHaveURL(/\/dental\/appointments$/);
  const nav = page.getByRole("navigation", { name: "Danh mục phòng khám" });
  await expect(nav.getByRole("link", { name: "Lịch hẹn" })).toBeVisible();
  await expect(nav.getByText("Tổng quan", { exact: true })).toHaveCount(0);
  await expect(nav.getByText("Báo cáo tài chính", { exact: true })).toHaveCount(0);
  await expect(nav.getByText("Hóa đơn & Thu ngân", { exact: true })).toHaveCount(0);
  await expect(nav.getByText("Kho vật tư", { exact: true })).toHaveCount(0);

  await expect(page.getByRole("heading", { name: "Lịch hẹn" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Tiếp đón/ })).toHaveCount(0);
  expect(receptionCalls).toEqual([]);
});

test("Bác sĩ mở trực tiếp báo cáo tài chính thấy thông báo thiếu quyền, không gọi API", async ({ page }) => {
  const reportCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/reports/financial")) reportCalls.push(request.url());
  });

  await page.goto("/dental/reports/financial");

  await expect(page.getByText("Bạn chưa có quyền xem báo cáo tài chính")).toBeVisible();
  expect(reportCalls).toEqual([]);
});

test("Lễ tân thấy tab tiếp đón và hóa đơn, không thấy báo cáo tài chính", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: receptionistUser }));

  await page.goto("/dental/appointments");

  const workspaceNav = page.getByRole("navigation", { name: "Lịch hẹn và tiếp đón" });
  await expect(workspaceNav.getByRole("link", { name: /Tiếp đón/ })).toBeVisible();
  await expect(workspaceNav.getByRole("link", { name: "Lịch hẹn" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Danh mục phòng khám" });
  await nav.getByRole("button", { name: "Tài chính" }).click();
  await expect(nav.getByText("Hóa đơn & Thu ngân", { exact: true })).toBeVisible();
  await expect(nav.getByText("Báo cáo tài chính", { exact: true })).toHaveCount(0);
  await expect(nav.getByText("Tổng quan", { exact: true })).toHaveCount(0);
});

test("Sidebar cập nhật quyền sau khi token được làm mới", async ({ page }) => {
  let current = receptionistUser;
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: current }));

  await page.goto("/dental/appointments");
  const nav = page.getByRole("navigation", { name: "Danh mục phòng khám" });
  await expect(nav.getByText("Lịch hẹn", { exact: true }).first()).toBeVisible();
  await expect(nav.getByText("Tổng quan", { exact: true })).toHaveCount(0);

  current = { ...receptionistUser, permissions: [...receptionistUser.permissions, "reports.view"] };
  await page.evaluate(() => window.dispatchEvent(new Event("auth:token-refreshed")));
  await expect(nav.getByText("Tổng quan", { exact: true })).toBeVisible();

  current = receptionistUser;
  await page.evaluate(() => window.dispatchEvent(new Event("auth:token-refreshed")));
  await expect(nav.getByText("Tổng quan", { exact: true })).toHaveCount(0);
});

test("Trang chặn quyền không vi phạm axe ở 390px và 1440px", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dental/reports/financial");
    await expect(page.getByText("Bạn chưa có quyền xem báo cáo tài chính")).toBeVisible();
    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(scan.violations, `reports/financial @ ${width}`).toEqual([]);
  }
});
