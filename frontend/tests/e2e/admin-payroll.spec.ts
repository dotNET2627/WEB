import { expect, test, type Page, type Route } from "@playwright/test";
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

const doctorId = "dddddddd-dddd-dddd-dddd-dddddddddddd";

const roles = [
  { id: "role-doctor", name: "Doctor", description: "Bác sĩ điều trị", isSystem: true, permissions: ["patients.read"] },
  { id: "role-receptionist", name: "Receptionist", description: "Lễ tân phòng khám", isSystem: true, permissions: ["patients.read"] }
];

const currentPeriod = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" })
  .format(new Date())
  .slice(0, 7);

const salaryRows = [
  {
    userId: staffAccount.id,
    fullName: staffAccount.fullName,
    email: staffAccount.email,
    isActive: true,
    isSystemAccount: false,
    assignments: [{ roleId: "role-receptionist", clinicId: clinic.id }],
    baseSalary: 15_000_000,
    salaryEffectiveFrom: "2026-12-01",
    totalBonus: 2_000_000
  },
  {
    userId: doctorId,
    fullName: "Bác sĩ Minh",
    email: "minh@clinic.vn",
    isActive: true,
    isSystemAccount: false,
    assignments: [{ roleId: "role-doctor", clinicId: null }],
    baseSalary: null,
    salaryEffectiveFrom: null,
    totalBonus: 0
  }
];

const salaryHistory = [
  {
    id: "hist-1",
    baseSalary: 18_000_000,
    effectiveFrom: "2027-01-01",
    effectiveTo: null,
    note: "Điều chỉnh định kỳ",
    createdAt: "2026-12-19T03:00:00Z"
  },
  {
    id: "hist-2",
    baseSalary: 15_000_000,
    effectiveFrom: "2026-12-01",
    effectiveTo: "2026-12-31",
    note: null,
    createdAt: "2026-11-30T03:00:00Z"
  }
];

const bonusRows = [
  {
    id: "bonus-1",
    userId: staffAccount.id,
    fullName: staffAccount.fullName,
    email: staffAccount.email,
    period: "2026-12",
    amount: 2_000_000,
    category: "overtime",
    reason: "Tăng ca cuối năm",
    awardedAt: "2026-12-10",
    status: "pending",
    createdAt: "2026-12-10T03:00:00Z",
    approvedAt: null,
    paidAt: null,
    voidReason: null
  },
  {
    id: "bonus-2",
    userId: doctorId,
    fullName: "Bác sĩ Minh",
    email: "minh@clinic.vn",
    period: "2026-12",
    amount: 500_000,
    category: "holiday",
    reason: "Thưởng lễ 2/9",
    awardedAt: "2026-12-12",
    status: "approved",
    createdAt: "2026-12-12T03:00:00Z",
    approvedAt: "2026-12-13T03:00:00Z",
    paidAt: null,
    voidReason: null
  },
  {
    id: "bonus-3",
    userId: staffAccount.id,
    fullName: staffAccount.fullName,
    email: staffAccount.email,
    period: "2026-12",
    amount: 1_000_000,
    category: "performance",
    reason: "Thành tích quý 4",
    awardedAt: "2026-12-14",
    status: "paid",
    createdAt: "2026-12-14T03:00:00Z",
    approvedAt: "2026-12-15T03:00:00Z",
    paidAt: "2026-12-16T03:00:00Z",
    voidReason: null
  },
  {
    id: "bonus-4",
    userId: staffAccount.id,
    fullName: staffAccount.fullName,
    email: staffAccount.email,
    period: "2026-11",
    amount: 300_000,
    category: "other",
    reason: "Nhập nhầm khoản",
    awardedAt: "2026-11-20",
    status: "void",
    createdAt: "2026-11-20T03:00:00Z",
    approvedAt: null,
    paidAt: null,
    voidReason: "Sai số tiền"
  }
];

function periodPayload(period: string, status: "draft" | "locked" | "paid") {
  return {
    period,
    status,
    totalSalary: 15_000_000,
    totalBonus: 2_000_000,
    totalNetPay: 17_000_000,
    itemCount: 2,
    generatedAt: "2026-12-19T03:00:00Z",
    lockedAt: status === "draft" ? null : "2026-12-19T04:00:00Z",
    paidAt: status === "paid" ? "2026-12-19T05:00:00Z" : null,
    items: [
      {
        id: "item-1",
        userId: staffAccount.id,
        fullName: staffAccount.fullName,
        email: staffAccount.email,
        baseSalary: 15_000_000,
        totalBonus: 2_000_000,
        netPay: 17_000_000,
        bonuses: [
          {
            bonusId: "bonus-1",
            amount: 2_000_000,
            category: "overtime",
            reason: "Tăng ca cuối năm",
            awardedAt: "2026-12-10"
          }
        ],
        computedAt: "2026-12-19T03:00:00Z"
      },
      {
        id: "item-2",
        userId: doctorId,
        fullName: "Bác sĩ Minh",
        email: "minh@clinic.vn",
        baseSalary: 0,
        totalBonus: 0,
        netPay: 0,
        bonuses: [],
        computedAt: "2026-12-19T03:00:00Z"
      }
    ]
  };
}

function paged<T>(items: T[], pageSize = 20) {
  return { items, page: 1, pageSize, totalCount: items.length, totalPages: items.length ? 1 : 0 };
}

function problem(status: number, title: string, detail: string) {
  return { status, contentType: "application/problem+json", json: { title, detail } };
}

async function mockPayrollApi(page: Page) {
  await page.route("**/api/v1/auth/refresh-token", (route) =>
    route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } }));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: adminUser }));
  await page.route("**/api/v1/auth/revoke-token", (route) => route.fulfill({ status: 204 }));

  await page.route("**/api/v1/admin/payroll/salaries?*", (route) =>
    route.fulfill({ json: paged(salaryRows) }));
  await page.route("**/api/v1/admin/payroll/salaries/*/history", (route) =>
    route.fulfill({ json: salaryHistory }));
  await page.route("**/api/v1/admin/payroll/salaries/*", (route) => {
    if (route.request().method() === "PUT") return route.fulfill({ status: 204 });
    return route.fallback();
  });

  await page.route("**/api/v1/admin/payroll/bonuses?*", (route) =>
    route.fulfill({ json: paged(bonusRows) }));
  await page.route("**/api/v1/admin/payroll/bonuses", (route) => {
    if (route.request().method() === "POST") return route.fulfill({ status: 201, json: { id: "bonus-new" } });
    return route.fallback();
  });
  await page.route("**/api/v1/admin/payroll/bonuses/*", (route) => {
    if (route.request().method() === "PUT") return route.fulfill({ status: 204 });
    return route.fallback();
  });
  for (const action of ["approve", "pay", "void"]) {
    await page.route(`**/api/v1/admin/payroll/bonuses/*/${action}`, (route) => route.fulfill({ status: 204 }));
  }

  await page.route("**/api/v1/admin/payroll/periods?*", (route) => route.fulfill({ json: paged([]) }));
  await page.route("**/api/v1/admin/payroll/periods", (route) => {
    if (route.request().method() === "POST") {
      const period = (route.request().postDataJSON() as { period: string }).period;
      return route.fulfill({ json: periodPayload(period, "draft") });
    }
    return route.fallback();
  });
  await page.route("**/api/v1/admin/payroll/periods/*", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill(problem(404, "payroll.not_found", "Không tìm thấy kỳ lương."));
    }
    return route.fallback();
  });
  for (const action of ["lock", "pay"]) {
    await page.route(`**/api/v1/admin/payroll/periods/*/${action}`, (route) => route.fulfill({ status: 204 }));
  }

  await page.route("**/api/v1/admin/roles", (route) => route.fulfill({ json: { roles, permissions: ["patients.read"] } }));
  await page.route("**/api/v1/admin/staff-clinics", (route) => route.fulfill({ json: [clinic] }));
  await page.route("**/api/v1/admin/users?*", (route) =>
    route.fulfill({ json: paged([staffAccount]) }));
  await page.route("**/api/v1/admin/audit-logs/security-alerts", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/v1/notifications?*", (route) => route.fulfill({ json: paged([]) }));
}

interface CapturedRequest {
  method: string;
  url: string;
  body: unknown;
  headers: Record<string, string>;
}

async function captureRoute(page: Page, pattern: string, method: string, sink: CapturedRequest[], status = 204, json?: unknown) {
  await page.route(pattern, async (route: Route) => {
    const request = route.request();
    if (request.method() !== method) return route.fallback();
    sink.push({
      method: request.method(),
      url: request.url(),
      body: request.postDataJSON(),
      headers: request.headers()
    });
    await route.fulfill(json === undefined ? { status } : { status, json });
  });
}

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  await mockPayrollApi(page);
});

test("Payroll có 3 tab, tab Lương hiển thị lương hiệu lực và tổng thưởng theo tháng", async ({ page }) => {
  const initialSalaryRequest = page.waitForRequest((request) =>
    request.url().includes("/api/v1/admin/payroll/salaries?"));
  await page.goto("/admin/payroll");
  const salaryParams = new URL((await initialSalaryRequest).url()).searchParams;
  expect(salaryParams.get("period")).toBe(currentPeriod);
  expect(salaryParams.get("pageSize")).toBe("20");

  await expect(page.getByRole("heading", { name: "Lương & Thưởng", exact: true })).toBeVisible();
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveCount(3);
  await expect(page.getByRole("tab", { name: "Lương", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "Thưởng", exact: true })).toHaveAttribute("aria-selected", "false");
  await expect(page.getByRole("tab", { name: "Bảng lương", exact: true })).toHaveAttribute("aria-selected", "false");

  const receptionistRow = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await expect(receptionistRow).toBeVisible();
  await expect(receptionistRow.getByText("receptionist@clinic.vn")).toBeVisible();
  await expect(receptionistRow.getByText("Receptionist · Nha khoa Trung tâm")).toBeVisible();
  await expect(receptionistRow.getByText(/15\.000\.000/)).toBeVisible();
  await expect(receptionistRow.getByText("Từ 01/12/2026")).toBeVisible();
  await expect(receptionistRow.getByText(/2\.000\.000/)).toBeVisible();

  const doctorRow = page.getByRole("row", { name: /Bác sĩ Minh/ });
  await expect(doctorRow.getByText("Doctor · Toàn hệ thống")).toBeVisible();
  await expect(doctorRow.getByText("Chưa thiết lập")).toBeVisible();

  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Thưởng", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("row", { name: /Tăng ca cuối năm/ })).toBeVisible();

  await page.getByRole("tab", { name: "Bảng lương", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Bảng lương", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText(`Chưa có bảng lương kỳ ${currentPeriod}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tạo bảng lương", exact: true })).toBeVisible();
});

test("Lọc lương gửi query search và period", async ({ page }) => {
  await page.goto("/admin/payroll");
  await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

  await page.getByLabel("Tìm nhân sự").fill("minh");
  await page.getByLabel("Tháng thưởng").fill("2026-11");
  const requestPromise = page.waitForRequest((request) =>
    request.url().includes("/api/v1/admin/payroll/salaries?") && request.url().includes("period=2026-11"));
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  const params = new URL((await requestPromise).url()).searchParams;
  expect(params.get("search")).toBe("minh");
  expect(params.get("period")).toBe("2026-11");
  expect(params.get("page")).toBe("1");
  expect(params.get("pageSize")).toBe("20");
});

test("Sửa lương gửi PUT đúng payload kèm mật khẩu quản trị", async ({ page }) => {
  const captured: CapturedRequest[] = [];
  await captureRoute(page, "**/api/v1/admin/payroll/salaries/*", "PUT", captured);

  await page.goto("/admin/payroll");
  const row = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Sửa lương", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Sửa lương", exact: true })).toBeVisible();
  const salaryInput = drawer.getByLabel(/Lương cơ bản/);
  await expect(salaryInput).toHaveValue("15000000");
  await expect(drawer.getByText(/Mốc hiện tại: từ 01\/01\/2027/)).toBeVisible();
  await expect(drawer.getByLabel(/Ghi chú/)).toHaveValue("Điều chỉnh định kỳ");
  await salaryInput.fill("18000000");
  await drawer.getByLabel(/Ngày hiệu lực/).fill("2027-01-01");
  await drawer.getByLabel(/Ghi chú/).fill("Điều chỉnh định kỳ");
  await drawer.getByLabel(/Lý do thay đổi/).fill("Điều chỉnh lương tháng 12");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await drawer.getByRole("button", { name: "Lưu lương", exact: true }).click();

  await expect(page.getByText("Đã cập nhật lương cơ bản.", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(captured).toHaveLength(1);
  expect(captured[0].url).toContain(`/api/v1/admin/payroll/salaries/${staffAccount.id}`);
  expect(captured[0].body).toEqual({
    baseSalary: 18000000,
    effectiveFrom: "2027-01-01",
    note: "Điều chỉnh định kỳ",
    reason: "Điều chỉnh lương tháng 12"
  });
  expect(captured[0].headers["x-admin-password"]).toBe("admin-secret");
});

test("Drawer lịch sử lương hiển thị các mốc lương", async ({ page }) => {
  const requestedUrls: string[] = [];
  await page.route("**/api/v1/admin/payroll/salaries/*/history", (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({ json: salaryHistory });
  });

  await page.goto("/admin/payroll");
  const row = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await row.getByRole("button", { name: "Lịch sử", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Lịch sử lương", exact: true })).toBeVisible();
  await expect(drawer.getByText(/18\.000\.000/)).toBeVisible();
  await expect(drawer.getByText("Từ 01/01/2027 · Hiện tại")).toBeVisible();
  await expect(drawer.getByText("Điều chỉnh định kỳ")).toBeVisible();
  await expect(drawer.getByText(/15\.000\.000/)).toBeVisible();
  await expect(drawer.getByText("Từ 01/12/2026 đến 31/12/2026")).toBeVisible();
  await expect(drawer.getByText(/Ghi nhận lúc/)).toHaveCount(2);
  expect(requestedUrls.length).toBeGreaterThanOrEqual(1);
  for (const url of requestedUrls) {
    expect(url).toContain(`/api/v1/admin/payroll/salaries/${staffAccount.id}/history`);
  }

  await drawer.getByRole("button", { name: "Đóng", exact: true }).first().click();
  await expect(drawer).toHaveCount(0);
});

test("Lỗi 400 khi sửa lương hiển thị trong drawer", async ({ page }) => {
  await page.route("**/api/v1/admin/payroll/salaries/*", (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    return route.fulfill(problem(400, "payroll.invalid", "Ngày hiệu lực không được trước mốc hiện tại."));
  });

  await page.goto("/admin/payroll");
  const row = page.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await row.getByRole("button", { name: "Sửa lương", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel(/Lý do thay đổi/).fill("Điều chỉnh lương");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("sai-mat-khau");
  await drawer.getByRole("button", { name: "Lưu lương", exact: true }).click();

  await expect(drawer.getByRole("alert")).toContainText("Ngày hiệu lực không được trước mốc hiện tại.");
  await expect(drawer).toBeVisible();
});

test("Tab Thưởng hiển thị trạng thái, thao tác theo trạng thái và lọc gửi query", async ({ page }) => {
  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();

  const pendingRow = page.getByRole("row", { name: /Tăng ca cuối năm/ });
  await expect(pendingRow.getByText("2026-12", { exact: true })).toBeVisible();
  await expect(pendingRow.getByText("Tăng ca", { exact: true })).toBeVisible();
  await expect(pendingRow.getByText("Chờ duyệt", { exact: true })).toBeVisible();
  await expect(pendingRow.getByRole("button", { name: "Sửa", exact: true })).toBeVisible();
  await expect(pendingRow.getByRole("button", { name: "Duyệt", exact: true })).toBeVisible();
  await expect(pendingRow.getByRole("button", { name: "Hủy", exact: true })).toBeVisible();
  await expect(pendingRow.getByRole("button", { name: "Đã chi", exact: true })).toHaveCount(0);

  const approvedRow = page.getByRole("row", { name: /Thưởng lễ 2\/9/ });
  await expect(approvedRow.getByText("Đã duyệt", { exact: true })).toBeVisible();
  await expect(approvedRow.getByText("Lễ", { exact: true })).toBeVisible();
  await expect(approvedRow.getByRole("button", { name: "Sửa", exact: true })).toBeVisible();
  await expect(approvedRow.getByRole("button", { name: "Đã chi", exact: true })).toBeVisible();
  await expect(approvedRow.getByRole("button", { name: "Duyệt", exact: true })).toHaveCount(0);

  const paidRow = page.getByRole("row", { name: /Thành tích quý 4/ });
  await expect(paidRow.getByText("Đã chi", { exact: true })).toBeVisible();
  await expect(paidRow.getByRole("button", { name: "Hủy", exact: true })).toBeVisible();
  await expect(paidRow.getByRole("button", { name: "Sửa", exact: true })).toHaveCount(0);

  const voidRow = page.getByRole("row", { name: /Nhập nhầm khoản/ });
  await expect(voidRow.getByText("Đã hủy", { exact: true })).toBeVisible();
  await expect(voidRow.getByText("Sai số tiền", { exact: true })).toBeVisible();
  await expect(voidRow.getByRole("button", { name: "Hủy", exact: true })).toHaveCount(0);

  await page.getByLabel("Tìm khoản thưởng").fill("tăng ca");
  await page.getByLabel("Kỳ", { exact: true }).fill("2026-12");
  await page.getByRole("combobox", { name: "Trạng thái", exact: true }).selectOption("pending");
  await page.getByRole("combobox", { name: "Loại", exact: true }).selectOption("overtime");
  const requestPromise = page.waitForRequest((request) =>
    request.url().includes("/api/v1/admin/payroll/bonuses?") &&
    request.url().includes("status=pending") &&
    request.url().includes("category=overtime"));
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  const params = new URL((await requestPromise).url()).searchParams;
  expect(params.get("search")).toBe("tăng ca");
  expect(params.get("period")).toBe("2026-12");
  expect(params.get("status")).toBe("pending");
  expect(params.get("category")).toBe("overtime");
  expect(params.get("page")).toBe("1");
  expect(params.get("pageSize")).toBe("20");
});

test("Thêm thưởng gửi POST đúng payload kèm mật khẩu", async ({ page }) => {
  const captured: CapturedRequest[] = [];
  await captureRoute(page, "**/api/v1/admin/payroll/bonuses", "POST", captured, 201, { id: "bonus-new" });

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  await page.getByRole("button", { name: "Thêm thưởng", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Thêm khoản thưởng", exact: true })).toBeVisible();
  await drawer.getByPlaceholder("Tìm theo tên hoặc email…").click();
  await drawer.getByRole("option", { name: /Lễ tân Trung tâm/ }).click();
  await drawer.getByLabel(/Số tiền/).fill("750000");
  await drawer.getByLabel(/Loại thưởng/).selectOption("performance");
  await drawer.getByLabel(/Kỳ thưởng/).fill("2026-12");
  await drawer.getByLabel(/Lý do thưởng/).fill("Thưởng nóng cuối năm");
  await drawer.getByLabel(/Ngày thưởng/).fill("2026-12-15");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await drawer.getByRole("button", { name: "Thêm khoản thưởng", exact: true }).click();

  await expect(page.getByText("Đã thêm khoản thưởng.", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(captured).toHaveLength(1);
  expect(captured[0].url).toContain("/api/v1/admin/payroll/bonuses");
  expect(captured[0].body).toEqual({
    userId: staffAccount.id,
    amount: 750000,
    category: "performance",
    reason: "Thưởng nóng cuối năm",
    period: "2026-12",
    awardedAt: "2026-12-15"
  });
  expect(captured[0].headers["x-admin-password"]).toBe("admin-secret");
});

test("Sửa thưởng gửi PUT đúng payload", async ({ page }) => {
  const captured: CapturedRequest[] = [];
  await captureRoute(page, "**/api/v1/admin/payroll/bonuses/*", "PUT", captured);

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  const row = page.getByRole("row", { name: /Thưởng lễ 2\/9/ });
  await row.getByRole("button", { name: "Sửa", exact: true }).click();

  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Sửa khoản thưởng", exact: true })).toBeVisible();
  await expect(drawer.getByLabel(/Số tiền/)).toHaveValue("500000");
  await expect(drawer.getByLabel(/Loại thưởng/)).toHaveValue("holiday");
  await expect(drawer.getByLabel(/Kỳ thưởng/)).toHaveValue("2026-12");
  await expect(drawer.getByLabel(/Lý do thưởng/)).toHaveValue("Thưởng lễ 2/9");
  await expect(drawer.getByLabel(/Ngày thưởng/)).toHaveValue("2026-12-12");
  await drawer.getByLabel(/Số tiền/).fill("600000");
  await drawer.getByLabel(/Loại thưởng/).selectOption("performance");
  await drawer.getByLabel(/Kỳ thưởng/).fill("2027-01");
  await drawer.getByLabel(/Lý do thưởng/).fill("Thưởng lễ cập nhật");
  await drawer.getByLabel(/Ngày thưởng/).fill("2026-12-13");
  await drawer.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await drawer.getByRole("button", { name: "Lưu thay đổi", exact: true }).click();

  await expect(page.getByText("Đã cập nhật khoản thưởng.", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(captured).toHaveLength(1);
  expect(captured[0].url).toContain("/api/v1/admin/payroll/bonuses/bonus-2");
  expect(captured[0].body).toEqual({
    amount: 600000,
    category: "performance",
    reason: "Thưởng lễ cập nhật",
    period: "2027-01",
    awardedAt: "2026-12-13"
  });
  expect(captured[0].headers["x-admin-password"]).toBe("admin-secret");
});

test("Duyệt, Đã chi và Hủy thưởng gửi POST action kèm lý do và mật khẩu", async ({ page }) => {
  const approves: CapturedRequest[] = [];
  const pays: CapturedRequest[] = [];
  const voids: CapturedRequest[] = [];
  await captureRoute(page, "**/api/v1/admin/payroll/bonuses/*/approve", "POST", approves);
  await captureRoute(page, "**/api/v1/admin/payroll/bonuses/*/pay", "POST", pays);
  await captureRoute(page, "**/api/v1/admin/payroll/bonuses/*/void", "POST", voids);

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();

  await page.getByRole("row", { name: /Tăng ca cuối năm/ })
    .getByRole("button", { name: "Duyệt", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Duyệt khoản thưởng", exact: true })).toBeVisible();
  await dialog.getByLabel(/Lý do thay đổi/).fill("Đủ điều kiện duyệt");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Duyệt khoản thưởng", exact: true }).click();
  await expect(page.getByText("Đã duyệt khoản thưởng.", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("row", { name: /Thưởng lễ 2\/9/ })
    .getByRole("button", { name: "Đã chi", exact: true }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Xác nhận đã chi khoản thưởng", exact: true })).toBeVisible();
  await dialog.getByLabel(/Lý do thay đổi/).fill("Đã chuyển khoản");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Đánh dấu đã chi", exact: true }).click();
  await expect(page.getByText("Đã đánh dấu khoản thưởng đã chi.", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("row", { name: /Thành tích quý 4/ })
    .getByRole("button", { name: "Hủy", exact: true }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Hủy khoản thưởng", exact: true })).toBeVisible();
  await dialog.getByLabel(/Lý do thay đổi/).fill("Chi nhầm");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Hủy khoản thưởng", exact: true }).click();
  await expect(page.getByText("Đã hủy khoản thưởng.", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);

  expect(approves).toHaveLength(1);
  expect(approves[0].url).toContain("/api/v1/admin/payroll/bonuses/bonus-1/approve");
  expect(approves[0].body).toEqual({ reason: "Đủ điều kiện duyệt" });
  expect(approves[0].headers["x-admin-password"]).toBe("admin-secret");

  expect(pays).toHaveLength(1);
  expect(pays[0].url).toContain("/api/v1/admin/payroll/bonuses/bonus-2/pay");
  expect(pays[0].body).toEqual({ reason: "Đã chuyển khoản" });
  expect(pays[0].headers["x-admin-password"]).toBe("admin-secret");

  expect(voids).toHaveLength(1);
  expect(voids[0].url).toContain("/api/v1/admin/payroll/bonuses/bonus-3/void");
  expect(voids[0].body).toEqual({ reason: "Chi nhầm" });
  expect(voids[0].headers["x-admin-password"]).toBe("admin-secret");
});

test("Lỗi period_locked hiển thị trong dialog thao tác thưởng", async ({ page }) => {
  await page.route("**/api/v1/admin/payroll/bonuses/*/approve", (route) =>
    route.fulfill(problem(400, "payroll.period_locked", "Kỳ lương đã khóa nên không thể thay đổi khoản thưởng.")));

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
  await page.getByRole("row", { name: /Tăng ca cuối năm/ })
    .getByRole("button", { name: "Duyệt", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Lý do thay đổi/).fill("Duyệt thưởng");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Duyệt khoản thưởng", exact: true }).click();

  await expect(dialog.getByRole("alert")).toContainText("Kỳ lương đã khóa nên không thể thay đổi khoản thưởng.");
  await expect(dialog).toBeVisible();
});

test("Tab Bảng lương tạo kỳ, hiển thị tổng và items, khóa kỳ rồi đánh dấu đã chi", async ({ page }) => {
  let exists = false;
  let status: "draft" | "locked" | "paid" = "draft";
  const generates: CapturedRequest[] = [];
  const locks: CapturedRequest[] = [];
  const pays: CapturedRequest[] = [];
  const periodData = () => periodPayload("2026-11", status);

  await page.route("**/api/v1/admin/payroll/periods/*", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    if (!exists) return route.fulfill(problem(404, "payroll.not_found", "Không tìm thấy kỳ lương."));
    return route.fulfill({ json: periodData() });
  });
  await page.route("**/api/v1/admin/payroll/periods", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const request = route.request();
    generates.push({
      method: request.method(),
      url: request.url(),
      body: request.postDataJSON(),
      headers: request.headers()
    });
    exists = true;
    status = "draft";
    return route.fulfill({ json: periodPayload("2026-11", "draft") });
  });
  await page.route("**/api/v1/admin/payroll/periods/*/lock", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const request = route.request();
    locks.push({
      method: request.method(),
      url: request.url(),
      body: request.postDataJSON(),
      headers: request.headers()
    });
    status = "locked";
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/v1/admin/payroll/periods/*/pay", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const request = route.request();
    pays.push({
      method: request.method(),
      url: request.url(),
      body: request.postDataJSON(),
      headers: request.headers()
    });
    status = "paid";
    return route.fulfill({ status: 204 });
  });

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Bảng lương", exact: true }).click();
  const periodPanel = page.locator("#payroll-panel-period");

  await periodPanel.getByLabel("Tháng lương").fill("2026-11");
  const viewRequest = page.waitForRequest((request) =>
    request.method() === "GET" && request.url().includes("/api/v1/admin/payroll/periods/2026-11"));
  await periodPanel.getByRole("button", { name: "Xem bảng lương", exact: true }).click();
  await viewRequest;

  await expect(periodPanel.getByText("Chưa có bảng lương kỳ 2026-11", { exact: true })).toBeVisible();
  await periodPanel.getByRole("button", { name: "Tạo bảng lương", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Tạo bảng lương", exact: true })).toBeVisible();
  await dialog.getByLabel(/Lý do thay đổi/).fill("Chốt bảng lương tháng 11");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Tạo bảng lương", exact: true }).click();

  await expect(page.getByText("Đã tạo bảng lương kỳ 2026-11.", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(generates).toHaveLength(1);
  expect(generates[0].url).toMatch(/\/api\/v1\/admin\/payroll\/periods$/);
  expect(generates[0].body).toEqual({ period: "2026-11", reason: "Chốt bảng lương tháng 11" });
  expect(generates[0].headers["x-admin-password"]).toBe("admin-secret");

  await expect(periodPanel.getByRole("heading", { name: "Kỳ lương 2026-11", exact: true })).toBeVisible();
  await expect(periodPanel.getByText("Nháp", { exact: true })).toBeVisible();
  const summary = (label: string) => periodPanel.getByText(label, { exact: true }).locator("..");
  await expect(summary("Tổng lương")).toContainText(/15\.000\.000/);
  await expect(summary("Tổng thưởng")).toContainText(/2\.000\.000/);
  await expect(summary("Tổng chi")).toContainText(/17\.000\.000/);

  const itemRow = periodPanel.getByRole("row", { name: /Lễ tân Trung tâm/ });
  await expect(itemRow).toContainText(/15\.000\.000/);
  await expect(itemRow).toContainText(/2\.000\.000/);
  await expect(itemRow).toContainText(/17\.000\.000/);
  await expect(itemRow).toContainText("Tăng ca cuối năm");
  await expect(itemRow).toContainText("10/12/2026");

  await periodPanel.getByRole("button", { name: "Khóa kỳ", exact: true }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Khóa kỳ lương", exact: true })).toBeVisible();
  await dialog.getByLabel(/Lý do thay đổi/).fill("Chốt kỳ tháng 11");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Khóa kỳ", exact: true }).click();

  await expect(page.getByText("Đã khóa kỳ lương 2026-11.", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(locks).toHaveLength(1);
  expect(locks[0].url).toContain("/api/v1/admin/payroll/periods/2026-11/lock");
  expect(locks[0].body).toEqual({ reason: "Chốt kỳ tháng 11" });
  expect(locks[0].headers["x-admin-password"]).toBe("admin-secret");

  await expect(periodPanel.getByText("Đã khóa", { exact: true })).toBeVisible();
  await expect(periodPanel.getByRole("button", { name: "Khóa kỳ", exact: true })).toHaveCount(0);
  await periodPanel.getByRole("button", { name: "Đánh dấu đã chi", exact: true }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Đánh dấu đã chi", exact: true })).toBeVisible();
  await dialog.getByLabel(/Lý do thay đổi/).fill("Đã chi lương");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Đánh dấu đã chi", exact: true }).click();

  await expect(page.getByText("Đã đánh dấu kỳ lương 2026-11 đã chi.", { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(pays).toHaveLength(1);
  expect(pays[0].url).toContain("/api/v1/admin/payroll/periods/2026-11/pay");
  expect(pays[0].body).toEqual({ reason: "Đã chi lương" });
  expect(pays[0].headers["x-admin-password"]).toBe("admin-secret");

  await expect(periodPanel.getByText("Đã chi", { exact: true })).toBeVisible();
  await expect(periodPanel.getByRole("button", { name: "Đánh dấu đã chi", exact: true })).toHaveCount(0);
});

test("Tab Bảng lương hiển thị lỗi thao tác kỳ trong dialog", async ({ page }) => {
  await page.route("**/api/v1/admin/payroll/periods/*", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({ json: periodPayload(currentPeriod, "draft") });
  });
  await page.route("**/api/v1/admin/payroll/periods/*/lock", (route) =>
    route.fulfill(problem(400, "payroll.invalid", "Kỳ lương đã khóa bởi người khác.")));

  await page.goto("/admin/payroll");
  await page.getByRole("tab", { name: "Bảng lương", exact: true }).click();
  const periodPanel = page.locator("#payroll-panel-period");
  await expect(periodPanel.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();
  await periodPanel.getByRole("button", { name: "Khóa kỳ", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Lý do thay đổi/).fill("Khóa kỳ");
  await dialog.getByLabel(/Mật khẩu quản trị/).fill("admin-secret");
  await dialog.getByRole("button", { name: "Khóa kỳ", exact: true }).click();

  await expect(dialog.getByRole("alert")).toContainText("Kỳ lương đã khóa bởi người khác.");
  await expect(dialog).toBeVisible();
});

test("Payroll không vi phạm axe và không tràn ngang ở 390/1440 trên cả 3 tab", async ({ page }) => {
  await page.route("**/api/v1/admin/payroll/periods/*", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({ json: periodPayload(currentPeriod, "draft") });
  });

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/payroll");
    await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

    let scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(scan.violations, `salary @ ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `salary @ ${width}`).toBe(width);

    await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
    await expect(page.getByRole("row", { name: /Tăng ca cuối năm/ })).toBeVisible();

    scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(scan.violations, `bonus @ ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `bonus @ ${width}`).toBe(width);

    await page.getByRole("tab", { name: "Bảng lương", exact: true }).click();
    const periodPanel = page.locator("#payroll-panel-period");
    await expect(periodPanel.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();

    scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(scan.violations, `period @ ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `period @ ${width}`).toBe(width);
  }
});

test("Capture payroll screenshots when requested", async ({ page }) => {
  test.skip(!process.env.PAYROLL_SHOTS, "Set PAYROLL_SHOTS=1 to capture review screenshots.");
  await page.route("**/api/v1/admin/payroll/periods/*", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({ json: periodPayload(currentPeriod, "draft") });
  });

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/admin/payroll");
    await expect(page.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/admin-payroll-full-${width}.png`, fullPage: true });

    await page.getByRole("tab", { name: "Thưởng", exact: true }).click();
    await expect(page.getByRole("row", { name: /Tăng ca cuối năm/ })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/admin-payroll-full-bonus-${width}.png`, fullPage: true });

    await page.getByRole("tab", { name: "Bảng lương", exact: true }).click();
    const periodPanel = page.locator("#payroll-panel-period");
    await expect(periodPanel.getByRole("row", { name: /Lễ tân Trung tâm/ })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/admin-payroll-full-period-${width}.png`, fullPage: true });
  }
});
