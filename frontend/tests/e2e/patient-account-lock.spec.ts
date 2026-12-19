import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const clinicId = "11111111-1111-1111-1111-111111111111";
const patientId = "22222222-2222-2222-2222-222222222222";
const patient = {
  id: patientId,
  patientCode: "BN-000123",
  fullName: "Nguyễn Văn A",
  dateOfBirth: "1990-05-15",
  phoneNumber: "0912345678",
  email: "a@example.test",
  verificationStatus: "Verified",
  source: "Staff",
  clinics: [{ clinicId, addedAt: "2026-01-01T00:00:00Z" }],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z"
};
const baseStaff = {
  id: "staff",
  activeClinicId: clinicId,
  fullName: "Demo",
  email: "demo@example.test",
  roles: ["SuperAdmin"],
  assignedClinicIds: [clinicId],
  permissions: ["patients.read", "patients.update", "patients.portal.manage", "clinics.read"]
};

async function setup(page: import("@playwright/test").Page, staff: typeof baseStaff, initialLocked = false) {
  let locked = initialLocked;
  const lockRequests: unknown[] = [];
  await page.route("**/api/**", route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/\/$/, "");
    if (req.method() === "PUT" && path.endsWith(`/patients/${patientId}/portal-access/lock`)) {
      const body = req.postDataJSON();
      lockRequests.push(body);
      locked = Boolean(body?.locked);
      return route.fulfill({ status: 204 });
    }
    if (req.method() === "GET" && path.endsWith(`/patients/${patientId}/portal-access`)) {
      return route.fulfill({ json: {
        inviteExpiresAt: null, sessionExpiresAt: null, emailApprovedUntil: null,
        emailLinked: false, googleLinked: false, otpLinked: false, isLocked: locked
      } });
    }
    let json: unknown = [];
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith(`/patients/${patientId}`)) json = patient;
    if (path.endsWith(`/patients/${patientId}/odontogram`)) json = [];
    return route.fulfill({ json });
  });
  return { lockRequests };
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
});

test("Bỏ tab Cổng bệnh nhân và khóa/mở khóa tài khoản cạnh Sửa thông tin", async ({ page }) => {
  const api = await setup(page, baseStaff);
  await page.goto(`/dental/patients/${patientId}`);
  await expect(page.getByRole("heading", { name: "Nguyễn Văn A" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cổng bệnh nhân" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sửa thông tin" })).toBeVisible();

  const lockButton = page.getByRole("button", { name: "Khóa tài khoản" });
  await expect(lockButton).toBeVisible();
  await expect(lockButton.locator("svg.lucide-lock")).toHaveCount(1);
  await lockButton.click();
  await expect.poll(() => api.lockRequests).toEqual([{ locked: true }]);
  const unlockButton = page.getByRole("button", { name: "Mở khóa" });
  await expect(unlockButton).toBeVisible();
  await expect(unlockButton.locator("svg.lucide-lock-open")).toHaveCount(1);
  await expect(lockButton).toHaveCount(0);

  await unlockButton.click();
  await expect.poll(() => api.lockRequests).toEqual([{ locked: true }, { locked: false }]);
  await expect(page.getByRole("button", { name: "Khóa tài khoản" })).toBeVisible();
});

test("Hồ sơ đang khóa hiển thị nút Mở khóa", async ({ page }) => {
  const api = await setup(page, baseStaff, true);
  await page.goto(`/dental/patients/${patientId}`);
  const unlockButton = page.getByRole("button", { name: "Mở khóa" });
  await expect(unlockButton).toBeVisible();
  await expect(unlockButton.locator("svg.lucide-lock-open")).toHaveCount(1);
  await unlockButton.click();
  await expect.poll(() => api.lockRequests).toEqual([{ locked: false }]);
  await expect(page.getByRole("button", { name: "Khóa tài khoản" })).toBeVisible();
});

test("Không có quyền quản lý cổng bệnh nhân thì không thấy nút khóa", async ({ page }) => {
  const limited = { ...baseStaff, roles: ["Receptionist"], permissions: ["patients.read", "patients.update", "clinics.read"] };
  await setup(page, limited);
  await page.goto(`/dental/patients/${patientId}`);
  await expect(page.getByRole("heading", { name: "Nguyễn Văn A" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Khóa tài khoản|Mở khóa/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cổng bệnh nhân" })).toHaveCount(0);
});

for (const width of [390, 1440] as const) {
  test(`Chi tiết bệnh nhân: không tràn ngang và axe sạch ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page, baseStaff, true);
    await page.goto(`/dental/patients/${patientId}`);
    await expect(page.getByRole("heading", { name: "Nguyễn Văn A" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mở khóa" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cổng bệnh nhân" })).toHaveCount(0);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const serious = scan.violations.filter(violation => violation.impact === "serious" || violation.impact === "critical");
    expect(serious.map(violation => `${violation.id} (${violation.impact}): ${violation.nodes.length} node(s)`)).toEqual([]);
  });
}
