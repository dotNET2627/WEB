import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const TIME_ZONE = "Asia/Ho_Chi_Minh";

const clinicA = {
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
  updatedAt: "2026-12-19T08:00:00Z"
};

const adminUser = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  email: "admin@clinic.vn",
  fullName: "Quản trị viên",
  activeClinicId: clinicA.id,
  roles: ["SuperAdmin"],
  permissions: ["reports.view", "clinics.read"],
  assignedClinicIds: []
};

const branchA = {
  clinicId: clinicA.id,
  clinicName: clinicA.name,
  isActive: true,
  appointments: { Pending: 1, Confirmed: 2, CheckedIn: 1, InProgress: 1, Completed: 4, Cancelled: 1, NoShow: 1 },
  totalAppointments: 11,
  completedVisits: 4,
  cancelledAppointments: 1,
  noShowAppointments: 1,
  inProgress: 1,
  totalCollected: 12_500_000,
  outstandingAmount: 2_000_000,
  lowStockItems: 3,
  expiringBatches: 1
};

const branchB = {
  clinicId: "22222222-2222-2222-2222-222222222222",
  clinicName: "Nha khoa Cầu Giấy",
  isActive: false,
  appointments: { Pending: 1, Confirmed: 0, CheckedIn: 0, InProgress: 1, Completed: 2, Cancelled: 2, NoShow: 0 },
  totalAppointments: 6,
  completedVisits: 2,
  cancelledAppointments: 2,
  noShowAppointments: 0,
  inProgress: 1,
  totalCollected: 3_000_000,
  outstandingAmount: 500_000,
  lowStockItems: 0,
  expiringBatches: 0
};

const totals = {
  totalAppointments: 17,
  completedVisits: 6,
  cancelledAppointments: 3,
  noShowAppointments: 1,
  inProgress: 2,
  totalCollected: 15_500_000,
  outstandingAmount: 2_500_000,
  lowStockItems: 3,
  expiringBatches: 1,
  activeClinics: 1,
  totalClinics: 2
};

const previousTotals = {
  totalAppointments: 10,
  completedVisits: 4,
  cancelledAppointments: 2,
  noShowAppointments: 1,
  totalCollected: 10_000_000
};

const emptyTotals = {
  totalAppointments: 0,
  completedVisits: 0,
  cancelledAppointments: 0,
  noShowAppointments: 0,
  inProgress: 0,
  totalCollected: 0,
  outstandingAmount: 0,
  lowStockItems: 0,
  expiringBatches: 0,
  activeClinics: 2,
  totalClinics: 2
};

const emptyPreviousTotals = {
  totalAppointments: 0,
  completedVisits: 0,
  cancelledAppointments: 0,
  noShowAppointments: 0,
  totalCollected: 0
};

function clinicToday(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(new Date());
}

function addDays(dateKey: string, delta: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return date.toISOString().slice(0, 10);
}

function listDays(from: string, to: string): string[] {
  const days: string[] = [];
  let current = from;
  while (current <= to && days.length < 100) {
    days.push(current);
    current = addDays(current, 1);
  }
  return days;
}

function buildTrend(from: string, to: string) {
  const appointmentSamples = [2, 3, 1, 4, 2, 3, 2];
  const completedSamples = [1, 1, 0, 2, 1, 1, 0];
  const collectedSamples = [1_000_000, 2_500_000, 0, 3_000_000, 1_500_000, 2_000_000, 5_500_000];
  return listDays(from, to).map((dateKey, index) => ({
    dateKey,
    appointments: appointmentSamples[index % appointmentSamples.length],
    completedVisits: completedSamples[index % completedSamples.length],
    cancelledVisits: index % 5 === 0 ? 1 : 0,
    noShowVisits: 0,
    totalCollected: collectedSamples[index % collectedSamples.length]
  }));
}

function buildOverview(from: string, to: string) {
  return {
    from,
    to,
    updatedAt: "2026-12-19T08:30:00Z",
    totals,
    previousTotals,
    branches: [branchA, branchB],
    trend: buildTrend(from, to)
  };
}

function formatVnd(value: number): string {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value);
}

async function mockAdminApi(page: Page) {
  await page.route("**/api/v1/auth/refresh-token", (route) =>
    route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } }));
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: adminUser }));
  await page.route("**/api/v1/auth/revoke-token", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/v1/notifications*", (route) =>
    route.fulfill({ json: { data: { items: [], unreadCount: 0 }, message: null } }));
  await page.route("**/api/v1/clinics?*", (route) => route.fulfill({
    json: { items: [clinicA], totalCount: 1, page: 1, pageSize: 20 }
  }));
  await page.route("**/api/v1/clinics/*", (route) => route.fulfill({ json: clinicA }));
  await page.route("**/api/v1/admin/dashboard/overview*", (route) => {
    const url = new URL(route.request().url());
    const today = clinicToday();
    return route.fulfill({
      json: buildOverview(url.searchParams.get("from") ?? today, url.searchParams.get("to") ?? today)
    });
  });
}

function trackOverviewRequests(page: Page): URL[] {
  const requests: URL[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/admin/dashboard/overview")) {
      requests.push(new URL(request.url()));
    }
  });
  return requests;
}

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  await mockAdminApi(page);
});

test("Admin overview mặc định: query 7 ngày, 4 KPI, 4 biểu đồ và bảng 2 chiều", async ({ page }) => {
  const requests = trackOverviewRequests(page);
  const today = clinicToday();

  await page.goto("/admin/dashboard");

  await expect(page.getByRole("heading", { name: "Tổng quan toàn chuỗi" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tổng lịch hẹn" })).toBeVisible();

  expect(requests.length).toBeGreaterThan(0);
  expect(requests[0].searchParams.get("from")).toBe(addDays(today, -6));
  expect(requests[0].searchParams.get("to")).toBe(today);
  expect(requests[0].searchParams.has("clinicId")).toBe(false);

  const appointmentsKpi = page.getByRole("region", { name: "Tổng lịch hẹn", exact: true });
  await expect(appointmentsKpi).toContainText("17");
  await expect(appointmentsKpi).toContainText("Hoàn thành 6 · Hủy 3 · Vắng 1");
  await expect(appointmentsKpi).toContainText("+70%");

  const collectedKpi = page.getByRole("region", { name: "Thực thu", exact: true });
  await expect(collectedKpi).toContainText(formatVnd(15_500_000));
  await expect(collectedKpi).toContainText("Đã thu trong kỳ");
  await expect(collectedKpi).toContainText("+55%");

  const debtKpi = page.getByRole("region", { name: "Công nợ hiện tại", exact: true });
  await expect(debtKpi).toContainText(formatVnd(2_500_000));
  await expect(debtKpi).toContainText("Tại thời điểm hiện tại");

  const stockKpi = page.getByRole("region", { name: "Cảnh báo kho hiện tại", exact: true });
  await expect(stockKpi).toContainText("4");
  await expect(stockKpi).toContainText("Tồn thấp 3 · Lô cận hạn 1");

  for (const label of [
    "Phân bố trạng thái lịch hẹn",
    "Diễn biến thực thu theo ngày",
    "Xu hướng lịch hẹn và hoàn thành",
    "Thực thu và công nợ theo chi nhánh"
  ]) {
    await expect(page.getByRole("region", { name: label })).toBeVisible();
  }

  await expect(page.getByRole("heading", { name: "Bảng 2 chiều theo chi nhánh" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Lịch hẹn theo trạng thái" })).toHaveAttribute("aria-selected", "true");
  const statusPanel = page.locator("#branch-matrix-panel-status");
  await expect(statusPanel.getByRole("rowheader", { name: clinicA.name, exact: true })).toBeVisible();
  await expect(statusPanel.getByRole("rowheader", { name: /Nha khoa Cầu Giấy/ })).toContainText("Ngừng hoạt động");
  await expect(statusPanel.getByRole("row", { name: /Tổng chuỗi/ })).toBeVisible();
  await expect(page.getByText(/Cập nhật/)).toBeVisible();
});

test("Admin overview: preset 30 ngày gửi đúng query, from > to báo lỗi và không gọi API", async ({ page }) => {
  const requests = trackOverviewRequests(page);
  const today = clinicToday();

  await page.goto("/admin/dashboard");
  await expect(page.getByRole("region", { name: "Tổng lịch hẹn" })).toBeVisible();
  const initialCount = requests.length;

  await page.getByRole("button", { name: "30 ngày", exact: true }).click();
  await expect.poll(() => requests.length).toBe(initialCount + 1);
  const monthRequest = requests.at(-1)!;
  expect(monthRequest.searchParams.get("from")).toBe(addDays(today, -29));
  expect(monthRequest.searchParams.get("to")).toBe(today);
  await expect(page.getByRole("button", { name: "30 ngày", exact: true })).toHaveAttribute("aria-pressed", "true");

  await expect(page.getByRole("region", { name: "Tổng lịch hẹn" })).toContainText("17");
  const countBeforeInvalid = requests.length;

  await page.getByRole("button", { name: "Tùy chọn", exact: true }).click();
  const fromInput = page.getByLabel("Từ ngày");
  const toInput = page.getByLabel("Đến ngày");
  await expect(fromInput).toBeVisible();
  await expect(toInput).toBeVisible();

  await fromInput.fill(addDays(today, 1));
  await expect(page.getByText("Ngày bắt đầu không được sau ngày kết thúc.")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Ngày bắt đầu không được sau ngày kết thúc." })).toBeVisible();
  await page.waitForTimeout(300);
  expect(requests.length).toBe(countBeforeInvalid);

  await fromInput.fill(addDays(today, -95));
  await expect(page.getByText("Khoảng thời gian tối đa 90 ngày.")).toBeVisible();
  await page.waitForTimeout(300);
  expect(requests.length).toBe(countBeforeInvalid);
});

test("Admin overview: lọc chi nhánh gửi clinicId và giữ đủ lựa chọn chi nhánh", async ({ page }) => {
  const requests = trackOverviewRequests(page);
  const today = clinicToday();
  await page.route("**/api/v1/admin/dashboard/overview*", (route) => {
    const url = new URL(route.request().url());
    const clinicId = url.searchParams.get("clinicId");
    const overview = buildOverview(url.searchParams.get("from") ?? today, url.searchParams.get("to") ?? today);
    return route.fulfill({
      json: clinicId
        ? { ...overview, branches: overview.branches.filter((branch) => branch.clinicId === clinicId) }
        : overview
    });
  });

  await page.goto("/admin/dashboard");
  await expect(page.getByRole("region", { name: "Tổng lịch hẹn", exact: true })).toBeVisible();

  const clinicSelect = page.getByRole("combobox", { name: "Chi nhánh", exact: true });
  await expect(clinicSelect.getByRole("option")).toHaveCount(3);
  const initialCount = requests.length;

  await clinicSelect.selectOption(branchB.clinicId);
  await expect.poll(() => requests.length).toBe(initialCount + 1);
  expect(requests.at(-1)?.searchParams.get("clinicId")).toBe(branchB.clinicId);
  await expect(clinicSelect.getByRole("option")).toHaveCount(3);
  await expect(clinicSelect).toHaveValue(branchB.clinicId);
  const statusPanel = page.locator("#branch-matrix-panel-status");
  await expect(statusPanel.getByRole("rowheader", { name: /Nha khoa Cầu Giấy/ })).toBeVisible();
  await expect(statusPanel.getByRole("rowheader", { name: clinicA.name, exact: true })).toHaveCount(0);
});

test("Admin overview: tab Tài chính & kho hiển thị đủ cột và footer tổng đúng", async ({ page }) => {
  await page.goto("/admin/dashboard");
  await expect(page.getByRole("heading", { name: "Bảng 2 chiều theo chi nhánh" })).toBeVisible();

  await page.getByRole("tab", { name: "Tài chính & kho" }).click();
  const metricsPanel = page.locator("#branch-matrix-panel-metrics");
  await expect(metricsPanel).toBeVisible();

  for (const header of ["Thực thu", "Công nợ", "Tỷ lệ hoàn thành", "Tỷ lệ hủy/vắng", "Tồn thấp", "Lô cận hạn"]) {
    await expect(metricsPanel.getByRole("columnheader", { name: header, exact: true })).toBeVisible();
  }

  const rowA = metricsPanel.getByRole("row", { name: /Nha khoa Trung tâm/ });
  await expect(rowA.getByRole("cell").nth(0)).toHaveText(formatVnd(branchA.totalCollected));
  await expect(rowA.getByRole("cell").nth(1)).toHaveText(formatVnd(branchA.outstandingAmount));
  await expect(rowA.getByRole("cell").nth(2)).toHaveText("36,4%");
  await expect(rowA.getByRole("cell").nth(3)).toHaveText("18,2%");
  await expect(rowA.getByRole("cell").nth(4)).toHaveText("3");
  await expect(rowA.getByRole("cell").nth(5)).toHaveText("1");

  const rowB = metricsPanel.getByRole("row", { name: /Nha khoa Cầu Giấy/ });
  await expect(rowB.getByRole("cell").nth(0)).toHaveText(formatVnd(branchB.totalCollected));
  await expect(rowB.getByRole("cell").nth(1)).toHaveText(formatVnd(branchB.outstandingAmount));
  await expect(rowB.getByRole("cell").nth(2)).toHaveText("33,3%");
  await expect(rowB.getByRole("cell").nth(3)).toHaveText("33,3%");
  await expect(rowB.getByRole("cell").nth(4)).toHaveText("0");
  await expect(rowB.getByRole("cell").nth(5)).toHaveText("0");

  const footer = metricsPanel.getByRole("row", { name: /Tổng chuỗi/ });
  const sumCollected = branchA.totalCollected + branchB.totalCollected;
  const sumOutstanding = branchA.outstandingAmount + branchB.outstandingAmount;
  const sumLowStock = branchA.lowStockItems + branchB.lowStockItems;
  const sumExpiring = branchA.expiringBatches + branchB.expiringBatches;
  await expect(footer.getByRole("cell").nth(0)).toHaveText(formatVnd(sumCollected));
  await expect(footer.getByRole("cell").nth(1)).toHaveText(formatVnd(sumOutstanding));
  await expect(footer.getByRole("cell").nth(2)).toHaveText("35,3%");
  await expect(footer.getByRole("cell").nth(3)).toHaveText("23,5%");
  await expect(footer.getByRole("cell").nth(4)).toHaveText(String(sumLowStock));
  await expect(footer.getByRole("cell").nth(5)).toHaveText(String(sumExpiring));
});

test("Admin overview: kỳ 1 ngày vẫn vẽ fallback cho biểu đồ miền và đường", async ({ page }) => {
  const today = clinicToday();
  const requests = trackOverviewRequests(page);
  await page.route("**/api/v1/admin/dashboard/overview*", (route) => {
    const url = new URL(route.request().url());
    const from = url.searchParams.get("from") ?? today;
    const to = url.searchParams.get("to") ?? today;
    return route.fulfill({
      json: {
        ...buildOverview(from, to),
        previousTotals: emptyPreviousTotals,
        trend: [{
          dateKey: today,
          appointments: 5,
          completedVisits: 2,
          cancelledVisits: 1,
          noShowVisits: 0,
          totalCollected: 2_000_000
        }]
      }
    });
  });

  await page.goto("/admin/dashboard");
  await expect(page.getByRole("region", { name: "Tổng lịch hẹn" })).toBeVisible();

  await page.getByRole("button", { name: "Hôm nay", exact: true }).click();
  await expect.poll(() => requests.some((url) => url.searchParams.get("from") === today && url.searchParams.get("to") === today)).toBe(true);
  await expect.poll(() => requests.at(-1)?.searchParams.get("from")).toBe(today);
  expect(requests.at(-1)?.searchParams.get("to")).toBe(today);
  await expect(page.getByRole("region", { name: "Tổng lịch hẹn", exact: true })).toContainText("—");

  const areaSection = page.getByRole("region", { name: "Diễn biến thực thu theo ngày" });
  await expect(areaSection.getByText("Chưa có khoản thu trong kỳ.")).toHaveCount(0);
  await expect(areaSection.locator("svg.recharts-surface").first()).toBeVisible();
  await expect(areaSection.locator(".recharts-bar-rectangle").first()).toBeVisible();

  const lineSection = page.getByRole("region", { name: "Xu hướng lịch hẹn và hoàn thành" });
  await expect(lineSection.getByText("Chưa có lịch hẹn trong kỳ.")).toHaveCount(0);
  await expect(lineSection.locator("svg.recharts-surface").first()).toBeVisible();
  await expect(lineSection.locator(".recharts-bar-rectangle").first()).toBeVisible();
});

test("Admin overview: response rỗng hiển thị empty state", async ({ page }) => {
  const today = clinicToday();
  await page.route("**/api/v1/admin/dashboard/overview*", (route) => {
    const url = new URL(route.request().url());
    const from = url.searchParams.get("from") ?? today;
    const to = url.searchParams.get("to") ?? today;
    return route.fulfill({
      json: {
        from,
        to,
        updatedAt: "2026-12-19T08:30:00Z",
        totals: emptyTotals,
        previousTotals: emptyPreviousTotals,
        branches: [],
        trend: []
      }
    });
  });

  await page.goto("/admin/dashboard");
  await expect(page.getByRole("heading", { name: "Tổng quan toàn chuỗi" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Chưa có dữ liệu chi nhánh trong kỳ" })).toBeVisible();
  await expect(page.getByText("Chọn kỳ khác hoặc bỏ lọc chi nhánh để xem số liệu vận hành.")).toBeVisible();
});

test("Admin overview: API lỗi hiện AdminAlert và nút Thử lại phục hồi dữ liệu", async ({ page }) => {
  const today = clinicToday();
  let shouldFail = true;
  const requests = trackOverviewRequests(page);
  await page.route("**/api/v1/admin/dashboard/overview*", (route) => {
    if (shouldFail) {
      return route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        json: { title: "overview.failed", detail: "Không thể tải tổng quan." }
      });
    }
    const url = new URL(route.request().url());
    return route.fulfill({
      json: buildOverview(url.searchParams.get("from") ?? today, url.searchParams.get("to") ?? today)
    });
  });

  await page.goto("/admin/dashboard");
  const alert = page.getByRole("alert").filter({ hasText: "Không thể tải tổng quan." });
  await expect(alert).toContainText("Không thể tải tổng quan.");
  const retry = alert.getByRole("button", { name: "Thử lại", exact: true });
  await expect(retry).toBeVisible();

  const countBeforeRetry = requests.length;
  shouldFail = false;
  await retry.click();

  await expect(page.getByRole("region", { name: "Tổng lịch hẹn" })).toBeVisible();
  await expect(page.getByText("Không thể tải tổng quan.")).toHaveCount(0);
  expect(requests.length).toBeGreaterThan(countBeforeRetry);
});

for (const width of [390, 1440] as const) {
  test(`Admin overview: axe sạch serious/critical và không tràn ngang ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/dashboard");
    await expect(page.getByRole("heading", { name: "Tổng quan toàn chuỗi" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Tổng lịch hẹn" })).toBeVisible();
    await expect(page.locator("svg.recharts-surface").first()).toBeVisible();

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
