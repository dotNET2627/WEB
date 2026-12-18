import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const clinic = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Nha khoa Trung tâm",
  address: "12 Nguyễn Huệ, Quận 1",
  phoneNumber: "028 3822 1999",
  email: "hello@dentalcare.vn",
  description: null,
  openingHours: null,
  logo: null,
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-12-18T08:00:00Z"
};

const managerUser = {
  id: "user-self",
  email: "quanly@clinic.vn",
  fullName: "Quản lý Trung tâm",
  activeClinicId: clinic.id,
  roles: ["ClinicAdmin"],
  permissions: ["settings.manage", "clinics.read"],
  assignedClinicIds: [clinic.id]
};

const roles = [
  { id: "role-manager", name: "Clinic Manager", description: "Quản lý chi nhánh" },
  { id: "role-receptionist", name: "Receptionist", description: "Lễ tân phòng khám" }
];

const accounts = [
  {
    id: managerUser.id,
    email: managerUser.email,
    fullName: managerUser.fullName,
    isActive: true,
    lockoutEnd: null,
    roleIds: ["role-manager"],
    isDefaultClinic: true
  },
  {
    id: "user-reception",
    email: "letan@clinic.vn",
    fullName: "Lễ tân Trung tâm",
    isActive: true,
    lockoutEnd: null,
    roleIds: ["role-receptionist"],
    isDefaultClinic: false
  }
];

async function mockClinicStaffApi(page: Page) {
  await page.route("**/api/v1/auth/refresh-token", (route) =>
    route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } }));
  await page.route("**/api/v1/auth/revoke-token", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: managerUser }));
  await page.route("**/api/v1/notifications?*", (route) =>
    route.fulfill({ json: { data: { items: [], unreadCount: 0 }, message: null } }));
  await page.route(`**/api/v1/clinics/${clinic.id}`, (route) => route.fulfill({ json: clinic }));
  await page.route("**/api/v1/clinic/staff-users/roles", (route) => route.fulfill({ json: roles }));
  await page.route("**/api/v1/clinic/staff-users?*", (route) =>
    route.fulfill({ json: { items: accounts, page: 1, pageSize: 20, totalCount: accounts.length } }));
}

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "staff", url: baseURL! }
  ]);
  await mockClinicStaffApi(page);
});

test("Clinic Staff: sidebar có mục tài khoản, list đúng chi nhánh và self bị khóa thao tác", async ({ page }) => {
  await page.goto("/dental/clinic-users");

  const nav = page.getByRole("navigation", { name: "Danh mục phòng khám" });
  await expect(nav.getByText("Tài khoản nhân sự", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tài khoản nhân sự" })).toBeVisible();
  await expect(page.getByText(/Nha khoa Trung tâm/).first()).toBeVisible();
  await expect(page.getByRole("row", { name: /Quản lý Trung tâm/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

  const selfRow = page.getByRole("row", { name: /Quản lý Trung tâm/ });
  await expect(selfRow.getByRole("button", { name: "Xem" })).toBeEnabled();
  await expect(selfRow.getByRole("button", { name: "Sửa" })).toBeDisabled();
  await expect(selfRow.getByRole("button", { name: "Gỡ khỏi chi nhánh" })).toBeDisabled();
});

test("Clinic Staff: tìm kiếm và lọc giữ đúng tham số, không gửi clinicId", async ({ page }) => {
  await page.goto("/dental/clinic-users");
  await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

  await page.getByLabel("Tên hoặc email").fill("letan");
  await page.getByLabel("Vai trò").selectOption("role-receptionist");
  await page.getByLabel("Trạng thái").selectOption("true");
  const requestPromise = page.waitForRequest((request) =>
    request.url().includes("/api/v1/clinic/staff-users?") && request.url().includes("search=letan"));
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  const request = await requestPromise;
  const url = new URL(request.url());
  expect(url.searchParams.get("search")).toBe("letan");
  expect(url.searchParams.get("roleId")).toBe("role-receptionist");
  expect(url.searchParams.get("isActive")).toBe("true");
  expect(url.searchParams.has("clinicId")).toBe(false);
});

test("Clinic Staff: xem chi tiết, sửa vai trò và gỡ khỏi chi nhánh gửi đúng payload", async ({ page }) => {
  let putPayload: Record<string, unknown> | undefined;
  let putPassword: string | undefined;
  let deletePayload: Record<string, unknown> | undefined;
  await page.route("**/api/v1/clinic/staff-users/*/roles", async (route) => {
    putPayload = route.request().postDataJSON() as Record<string, unknown>;
    putPassword = route.request().headers()["x-admin-password"];
    await route.fulfill({ status: 204 });
  });
  await page.route("**/api/v1/clinic/staff-users/*", async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    deletePayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 204 });
  });

  await page.goto("/dental/clinic-users");
  const row = page.getByRole("row", { name: /Lễ tân Trung tâm/ });

  await row.getByRole("button", { name: "Xem" }).click();
  const view = page.getByRole("dialog");
  await expect(view.getByRole("heading", { name: "Chi tiết tài khoản" })).toBeVisible();
  await expect(view.getByText("letan@clinic.vn")).toBeVisible();
  await expect(view.getByText("Receptionist", { exact: true })).toBeVisible();
  await view.getByRole("button", { name: "Đóng", exact: true }).last().click();

  await row.getByRole("button", { name: "Sửa" }).click();
  const edit = page.getByRole("dialog");
  await expect(edit.getByRole("heading", { name: "Sửa vai trò tại chi nhánh" })).toBeVisible();
  await edit.getByRole("checkbox", { name: /Clinic Manager/ }).check();
  await edit.getByRole("checkbox", { name: /Receptionist/ }).uncheck();
  await edit.getByLabel("Lý do thay đổi").fill("Đổi vai trò theo phân công mới");
  await edit.getByLabel("Mật khẩu của bạn").fill("SecretPass123!");
  await edit.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText("Đã cập nhật vai trò tại chi nhánh.")).toBeVisible();
  expect(putPayload).toEqual({ roleIds: ["role-manager"], reason: "Đổi vai trò theo phân công mới" });
  expect(putPassword).toBe("SecretPass123!");

  await row.getByRole("button", { name: "Gỡ khỏi chi nhánh" }).click();
  const remove = page.getByRole("dialog");
  await expect(remove.getByRole("heading", { name: "Gỡ tài khoản khỏi chi nhánh" })).toBeVisible();
  await remove.getByLabel(/Lý do thay đổi/).fill("Chuyển công tác chi nhánh khác");
  await remove.getByLabel("Mật khẩu của bạn").fill("SecretPass123!");
  await remove.getByRole("button", { name: "Gỡ khỏi chi nhánh" }).click();
  await expect(page.getByText("Đã gỡ tài khoản khỏi chi nhánh.")).toBeVisible();
  expect(deletePayload).toEqual({ reason: "Chuyển công tác chi nhánh khác" });
});

test("Clinic Staff: lỗi gỡ clinic cuối hiển thị trong dialog", async ({ page }) => {
  await page.route("**/api/v1/clinic/staff-users/*", async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    await route.fulfill({
      status: 400,
      contentType: "application/problem+json",
      json: { title: "staff.last_clinic", detail: "Tài khoản chỉ thuộc chi nhánh này. Hãy vô hiệu hóa tài khoản thay vì gỡ." }
    });
  });

  await page.goto("/dental/clinic-users");
  await page.getByRole("row", { name: /Lễ tân Trung tâm/ }).getByRole("button", { name: "Gỡ khỏi chi nhánh" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Lý do thay đổi/).fill("Thử gỡ");
  await dialog.getByLabel("Mật khẩu của bạn").fill("SecretPass123!");
  await dialog.getByRole("button", { name: "Gỡ khỏi chi nhánh" }).click();

  await expect(dialog.getByText(/Tài khoản chỉ thuộc chi nhánh này/)).toBeVisible();
  await expect(dialog).toBeVisible();
});

test("Clinic Staff: thiếu settings.manage bị chặn", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({ json: { ...managerUser, permissions: ["clinics.read"] } }));
  await page.goto("/dental/clinic-users");
  await expect(page.getByText("Bạn chưa có quyền quản lý tài khoản nhân sự.")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});

for (const width of [390, 1440] as const) {
  test(`Clinic Staff: axe sạch và không tràn ngang ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dental/clinic-users");
    await expect(page.getByRole("heading", { name: "Tài khoản nhân sự" })).toBeVisible();
    await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const serious = scan.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
    expect(serious.map((violation) => `${violation.id} (${violation.impact}): ${violation.nodes.length} node(s)`)).toEqual([]);
  });
}
