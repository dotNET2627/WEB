import { test, expect } from "@playwright/test";

async function mockLockedAccount(page: import("@playwright/test").Page, baseURL: string | undefined) {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }
  ]);
  await page.route("**/api/portal/account", route => route.fulfill({ json: {
    hasLinkedRecord: false, profileRequired: false, profiles: [], fullName: "Bệnh nhân bị khóa", locked: true
  } }));
  await page.route("**/api/portal/me", route => route.fulfill({ json: {
    title: "portal.record_required", detail: "Hãy liên kết hồ sơ bệnh nhân bằng mã phòng khám cấp."
  }, status: 403 }));
}

test("Tài khoản bị khóa: dashboard báo khóa và không cho tạo hồ sơ mới", async ({ page, baseURL }) => {
  await mockLockedAccount(page, baseURL);
  await page.goto("/portal/dashboard");
  await expect(page.getByRole("heading", { name: "Tài khoản đã bị khóa" })).toBeVisible();
  await expect(page.getByText(/Vui lòng liên hệ phòng khám/)).toBeVisible();
  await expect(page.getByText("Chưa liên kết hồ sơ")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Chưa có hồ sơ? Tạo hồ sơ tại chi nhánh" })).toHaveCount(0);
});

test("Tài khoản bị khóa: booking không hiện form tạo hồ sơ", async ({ page, baseURL }) => {
  await mockLockedAccount(page, baseURL);
  await page.goto("/portal/booking");
  await expect(page.getByRole("heading", { name: "Tài khoản đã bị khóa" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tạo hồ sơ và vào sổ khám" })).toHaveCount(0);
  await expect(page.getByLabel("Họ và tên")).toHaveCount(0);
});

test("Đăng nhập email hiển thị thông báo tài khoản bị khóa từ API", async ({ page }) => {
  await page.route("**/api/portal/google", route => route.fulfill({ json: { enabled: false } }));
  await page.route("**/api/portal/email", route => route.fulfill({
    status: 403,
    json: { title: "portal.locked", detail: "Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám." }
  }));
  await page.goto("/portal/login");
  await page.getByRole("button", { name: "Đăng nhập bằng email" }).click();
  await page.getByLabel("Email").fill("locked@example.test");
  await page.locator("#patient-password").fill("long-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator("#patient-form-error")).toContainText("Tài khoản bệnh nhân đã bị khóa");
});
