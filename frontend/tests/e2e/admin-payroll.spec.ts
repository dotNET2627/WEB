import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const clinic = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Nha khoa Trung tâm",
  isActive: true
};

const adminUser = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  email: "admin@clinic.vn",
  fullName: "Quản trị viên",
  activeClinicId: clinic.id,
  roles: ["SuperAdmin"],
  permissions: ["patients.read"],
  assignedClinicIds: []
};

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
  { id: "role-doctor", name: "Doctor", description: "Bác sĩ điều trị", isSystem: true, permissions: ["patients.read"] },
  { id: "role-receptionist", name: "Receptionist", description: "Lễ tân phòng khám", isSystem: true, permissions: ["patients.read"] }
];

const salaryRows = [
  {
    userId: staffAccount.id,
    fullName: staffAccount.fullName,
    email: staffAccount.email,
    isActive: true,
    isSystemAccount: false,
    assignments: [{ roleId: "role-receptionist", clinicId: clinic.id }],
    baseSalary: 15_000_000,
    totalBonus: 2_000_000
  },
  {
    userId: "dddddddd-dddd-dddd-dddd-dddddddddddd",
    fullName: "Bác sĩ Minh",
    email: "minh@clinic.vn",
    isActive: true,
    isSystemAccount: false,
    assignments: [{ roleId: "role-doctor", clinicId: null }],
    baseSalary: null,
    totalBonus: 0
  }
];

const bonusRows = [
  {
    id: "bonus-1",
    userId: staffAccount.id,
    fullName: staffAccount.fullName,
    email: staffAccount.email,
    amount: 2_000_000,
    reason: "Tăng ca",
    awardedAt: "2026-12-10T03:00:00Z",
    createdAt: "2026-12-10T03:00:00Z"
  },
  {
    id: "bonus-2",
    userId: "dddddddd-dddd-dddd-dddd-dddddddddddd",
    fullName: "Bác sĩ Minh",
    email: "minh@clinic.vn",
    amount: 500_000,
    reason: "Thưởng lễ",
    awardedAt: "2026-12-12T03:00:00Z",
    createdAt: "2026-12-12T03:00:00Z"
  }
];

async function mockPayrollApi(page: Page) {
  await page.route("**/api/v1/auth/refresh-token", (route) =>
    route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } }));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: adminUser }));
  await page.route("**/api/v1/auth/revoke-token", (route) => route.fulfill({ status: 200, json: {} }));

  await page.route("**/api/v1/admin/payroll/salaries?*", (route) => route.fulfill({
    json: { items: salaryRows, page: 1, pageSize: 20, totalCount: salaryRows.length, totalPages: 1 }
  }));
  await page.route("**/api/v1/admin/payroll/bonuses?*", (route) => route.fulfill({
    json: { items: bonusRows, page: 1, pageSize: 20, totalCount: bonusRows.length, totalPages: 1 }
  }));
  await page.route("**/api/v1/admin/roles", (route) => route.fulfill({ json: { roles, permissions: ["patients.read"] } }));
  await page.route("**/api/v1/admin/staff-clinics", (route) => route.fulfill({ json: [clinic] }));
  await page.route("**/api/v1/admin/users?*", (route) => route.fulfill({
    json: { items: [staffAccount], page: 1, pageSize: 20, totalCount: 1, totalPages: 1 }
  }));
  await page.route("**/api/v1/admin/audit-logs/security-alerts", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/notifications?*", (route) => route.fulfill({
    json: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 1 }
  }));
}

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  await mockPayrollApi(page);
});

test("Payroll có 2 tab, bảng lương hiện lương, tổng thưởng và tên vai trò", async ({ page }) => {
  await page.goto("/admin/payroll");
  await expect(page.getByRole("heading", { name: "Lương & Thưởng", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Lương & Thưởng", exact: true })).toBeVisible();

  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveCount(2);
  await expect(page.getByRole("tab", { name: "Lương", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Thưởng", exact: true })).toHaveAttribute("aria-selected", "false");

  const receptionistRow = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await expect(receptionistRow).toBeVisible();
  await expect(receptionistRow.getByText("receptionist@clinic.vn")).toBeVisible();
  await expect(receptionistRow.getByText("Receptionist · Nha khoa Trung tâm")).toBeVisible();
  await expect(receptionistRow.getByText(/15\.000\.000/)).toBeVisible();
  await expect(receptionistRow.getByText(/2\.000\.000/)).toBeVisible();

  const doctorRow = page.getByRole("row", { name: /Bác sĩ Minh/ });
  await expect(doctorRow.getByText("Doctor · Toàn hệ thống")).toBeVisible();
  await expect(doctorRow.getByText("Chưa thiết lập")).toBeVisible();

  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Thưởng", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("row", { name: /Tăng ca/ })).toBeVisible();
});

test("Tìm kiếm lương gửi query search", async ({ page }) => {
  await page.goto("/admin/payroll");
  await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

  await page.getByLabel("Tìm nhân sự").fill("minh");
  const requestPromise = page.waitForRequest((request) =>
    request.url().includes("/api/v1/admin/payroll/salaries?") && request.url().includes("search=minh"));
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  const request = await requestPromise;
  const params = new URL(request.url()).searchParams;
  expect(params.get("search")).toBe("minh");
  expect(params.get("page")).toBe("1");
  expect(params.get("pageSize")).toBe("20");
});

test("Sửa lương mở drawer và gửi PUT đúng payload kèm mật khẩu quản trị", async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  let headers: Record<string, string> | undefined;
  await page.route("**/api/v1/admin/payroll/salaries/*", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    body = route.request().postDataJSON() as Record<string, unknown>;
    headers = route.request().headers();
    await route.fulfill({ status: 204 });
  });

  await page.goto("/admin/payroll");
  const row = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Sửa lương", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Sửa lương", exact: true })).toBeVisible();
  const salaryInput = drawer.getByLabel(/Lương cơ bản/);
  await expect(salaryInput).toHaveValue("15000000");
  await salaryInput.fill("18000000");
  await drawer.getByLabel(/Lý do thay đổi/).fill("Điều chỉnh lương tháng 12");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await drawer.getByRole("button", { name: "Lưu lương", exact: true }).click();

  await expect(page.getByText("Đã cập nhật lương cơ bản.", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(body).toEqual({ baseSalary: 18000000, reason: "Điều chỉnh lương tháng 12" });
  expect(headers?.["x-admin-password"]).toBe("admin-secret");
});

test("Lỗi 400 khi sửa lương hiển thị trong drawer", async ({ page }) => {
  await page.route("**/api/v1/admin/payroll/salaries/*", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await route.fulfill({
      status: 400,
      contentType: "application/problem+json",
      json: { title: "payroll.invalid", detail: "Mật khẩu quản trị không chính xác." }
    });
  });

  await page.goto("/admin/payroll");
  const row = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await row.getByRole("button", { name: "Sửa lương", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel(/Lý do thay đổi/).fill("Điều chỉnh lương");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("sai-mat-khau");
  await drawer.getByRole("button", { name: "Lưu lương", exact: true }).click();

  await expect(drawer.getByRole("alert")).toContainText("Mật khẩu quản trị không chính xác.");
  await expect(drawer).toBeVisible();
});

test("Tab Thưởng hiển thị list và tìm kiếm gửi query", async ({ page }) => {
  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();

  const row = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("Tăng ca", { exact: true })).toBeVisible();
  await expect(row.getByText(/2\.000\.000/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Bác sĩ Minh/ }).getByText("Thưởng lễ", { exact: true })).toBeVisible();

  await page.getByLabel("Tìm khoản thưởng").fill("tăng ca");
  const requestPromise = page.waitForRequest((request) =>
    request.url().includes("/api/v1/admin/payroll/bonuses?") && request.url().includes("search=t%C4%83ng+ca"));
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  const request = await requestPromise;
  const params = new URL(request.url()).searchParams;
  expect(params.get("search")).toBe("tăng ca");
  expect(params.get("page")).toBe("1");
});

test("Thêm thưởng gửi POST đúng payload", async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  let headers: Record<string, string> | undefined;
  await page.route("**/api/v1/admin/payroll/bonuses", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    body = route.request().postDataJSON() as Record<string, unknown>;
    headers = route.request().headers();
    await route.fulfill({ status: 201, json: { id: "bonus-new" } });
  });

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  await page.getByRole("button", { name: "Thêm thưởng", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Thêm khoản thưởng", exact: true })).toBeVisible();
  await drawer.getByLabel(/Nhân sự/).click();
  await drawer.getByRole("option", { name: /Lễ tân Trung tâm/ }).click();
  await drawer.getByLabel(/Số tiền/).fill("750000");
  await drawer.getByLabel(/Lý do thưởng/).fill("Thưởng nóng cuối năm");
  await drawer.getByLabel(/Ngày thưởng/).fill("2026-12-15");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await drawer.getByRole("button", { name: "Thêm khoản thưởng", exact: true }).click();

  await expect(page.getByText("Đã thêm khoản thưởng.", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(body).toEqual({
    userId: staffAccount.id,
    amount: 750000,
    reason: "Thưởng nóng cuối năm",
    awardedAt: new Date("2026-12-15T00:00:00").toISOString()
  });
  expect(headers?.["x-admin-password"]).toBe("admin-secret");
});

test("Sửa thưởng gửi PUT đúng payload", async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  let headers: Record<string, string> | undefined;
  let method: string | undefined;
  await page.route("**/api/v1/admin/payroll/bonuses/*", async (route) => {
    method = route.request().method();
    if (method !== "PUT") return route.fallback();
    body = route.request().postDataJSON() as Record<string, unknown>;
    headers = route.request().headers();
    await route.fulfill({ status: 204 });
  });

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  const row = page.getByRole("row", { name: /Tăng ca/ });
  await row.getByRole("button", { name: "Sửa", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Sửa khoản thưởng", exact: true })).toBeVisible();
  await drawer.getByLabel(/Số tiền/).fill("2500000");
  await drawer.getByLabel(/Lý do thưởng/).fill("Tăng ca tháng 12");
  await drawer.getByLabel(/Ngày thưởng/).fill("2026-12-11");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await drawer.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();

  await expect(page.getByText("Đã cập nhật khoản thưởng.", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(method).toBe("PUT");
  expect(body).toEqual({
    amount: 2500000,
    reason: "Tăng ca tháng 12",
    awardedAt: new Date("2026-12-11T00:00:00").toISOString()
  });
  expect(headers?.["x-admin-password"]).toBe("admin-secret");
});

test("Xóa thưởng qua dialog gửi DELETE đúng payload", async ({ page }) => {
  let method: string | undefined;
  let body: Record<string, unknown> | undefined;
  let headers: Record<string, string> | undefined;
  await page.route("**/api/v1/admin/payroll/bonuses/*", async (route) => {
    method = route.request().method();
    if (method !== "DELETE") return route.fallback();
    body = route.request().postDataJSON() as Record<string, unknown>;
    headers = route.request().headers();
    await route.fulfill({ status: 204 });
  });

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  const row = page.getByRole("row", { name: /Tăng ca/ });
  await row.getByRole("button", { name: "Xóa", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Xóa khoản thưởng", exact: true })).toBeVisible();
  await dialog.getByLabel(/Lý do thay đổi/).fill("Nhập nhầm khoản thưởng");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Xóa khoản thưởng", exact: true }).click();

  await expect(page.getByText("Đã xóa khoản thưởng.", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(method).toBe("DELETE");
  expect(body).toEqual({ reason: "Nhập nhầm khoản thưởng" });
  expect(headers?.["x-admin-password"]).toBe("admin-secret");
});

test("Lỗi 400 khi xóa thưởng hiển thị trong dialog", async ({ page }) => {
  await page.route("**/api/v1/admin/payroll/bonuses/*", async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    await route.fulfill({
      status: 400,
      contentType: "application/problem+json",
      json: { title: "payroll.invalid", detail: "Không thể xóa khoản thưởng đã ghi nhận." }
    });
  });

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  const row = page.getByRole("row", { name: /Tăng ca/ });
  await row.getByRole("button", { name: "Xóa", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Lý do thay đổi/).fill("Nhập nhầm");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Xóa khoản thưởng", exact: true }).click();

  await expect(dialog.getByRole("alert")).toContainText("Không thể xóa khoản thưởng đã ghi nhận.");
  await expect(dialog).toBeVisible();
});

test("Payroll không vi phạm axe và không tràn ngang ở 390/1440", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/payroll");
    await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

    let scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(scan.violations, `salary @ ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `salary @ ${width}`).toBe(width);

    await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
    await expect(page.getByRole("row", { name: /Tăng ca/ })).toBeVisible();

    scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(scan.violations, `bonus @ ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `bonus @ ${width}`).toBe(width);
  }
});

test("Capture payroll screenshots when requested", async ({ page }) => {
  test.skip(!process.env.PAYROLL_SHOTS, "Set PAYROLL_SHOTS=1 to capture review screenshots.");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/admin/payroll");
    await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/admin-payroll-${width}.png`, fullPage: true });

    await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
    await expect(page.getByRole("row", { name: /Tăng ca/ })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/admin-payroll-bonus-${width}.png`, fullPage: true });

    await page.getByRole("button", { name: "Thêm thưởng", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/admin-payroll-drawer-${width}.png`, fullPage: false });
    await page.getByRole("button", { name: "Hủy bỏ", exact: true }).click();

    await page.getByRole("tab", { name: "Lương", exact: true }).click();
    await page.getByRole("row", { name: /Lễ tân Trung tâm/ }).getByRole("button", { name: "Sửa lương", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/admin-payroll-salary-drawer-${width}.png`, fullPage: false });
  }
});
