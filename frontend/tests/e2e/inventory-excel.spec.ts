import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const clinicId = "11111111-1111-1111-1111-111111111111";
const staff = {
  id: "staff",
  activeClinicId: clinicId,
  fullName: "Quản lý kho",
  email: "inventory@example.test",
  roles: ["SuperAdmin"],
  assignedClinicIds: [clinicId],
  permissions: ["inventory.read", "inventory.import", "patients.read", "clinics.read"]
};

const items = [
  {
    id: "item-1", clinicId, code: "VT-001", name: "Găng tay", category: "Dụng cụ tiêu hao", unit: "Hộp",
    minimumStock: 2, totalQuantityOnHand: 10, isLowStock: false, isActive: true, company: "ABC",
    description: "Găng tay y tế", createdAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-01T08:00:00Z"
  },
  {
    id: "item-2", clinicId, code: "VT-002", name: "Khẩu trang", category: "Dụng cụ tiêu hao", unit: "Hộp",
    minimumStock: 1, totalQuantityOnHand: 4, isLowStock: false, isActive: true, company: "ABC",
    description: "", createdAt: "2026-12-02T08:00:00Z", updatedAt: "2026-12-02T08:00:00Z"
  }
];

const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const importResult = {
  totalRows: 3,
  imported: 2,
  skipped: 1,
  errors: [{ row: 4, code: "X", message: "Mã đã tồn tại" }]
};

async function setup(page: Page, options: { user?: typeof staff; failImport?: boolean; manyErrors?: boolean } = {}) {
  const user = options.user ?? staff;
  let listCalls = 0;
  let templateCalls = 0;
  let exportCalls = 0;
  let importCalls = 0;
  const requests: string[] = [];
  const importRequests: { contentType: string; body: string }[] = [];
  const result = options.manyErrors
    ? {
        totalRows: 24,
        imported: 4,
        skipped: 20,
        errors: Array.from({ length: 20 }, (_, index) => ({
          row: index + 5,
          code: `VT-${String(index + 1).padStart(3, "0")}`,
          message: `Mã VT-${String(index + 1).padStart(3, "0")} đã tồn tại trong chi nhánh.`
        }))
      }
    : importResult;
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/\/$/, "");
    requests.push(`${request.method()} ${path}`);
    if (path.endsWith("/auth/refresh-token")) {
      return route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } });
    }
    if (path.endsWith("/auth/me")) return route.fulfill({ json: user });
    if (path.endsWith("/notifications")) return route.fulfill({ json: { data: { items: [], unreadCount: 0 } } });
    if (path.endsWith("/inventory/items/template")) {
      templateCalls++;
      return route.fulfill({ status: 200, contentType: xlsxType, body: Buffer.from("PK-fake-template") });
    }
    if (path.endsWith("/inventory/items/export")) {
      exportCalls++;
      return route.fulfill({ status: 200, contentType: xlsxType, body: Buffer.from("PK-fake-export") });
    }
    if (path.endsWith("/inventory/items/import")) {
      importCalls++;
      importRequests.push({
        contentType: request.headers()["content-type"] ?? "",
        body: request.postDataBuffer()?.toString("latin1") ?? ""
      });
      if (options.failImport) {
        return route.fulfill({
          status: 400,
          json: {
            title: "Invalid file",
            detail: "Thiếu cột bắt buộc: Mã vật tư.",
            status: 400,
            code: "inventory.import_invalid_file"
          }
        });
      }
      return route.fulfill({ json: result });
    }
    if (path.endsWith("/inventory/items")) {
      if (request.method() === "GET") listCalls++;
      return route.fulfill({ json: items });
    }
    if (path.endsWith("/inventory/alerts")) {
      return route.fulfill({
        json: {
          totalInventoryValuation: 0, totalActiveItems: 2, lowStockCount: 0, expiringSoonCount: 0,
          expiredCount: 0, lowStockItems: [], expiringBatches: []
        }
      });
    }
    return route.fulfill({ json: [] });
  });
  return {
    getListCalls: () => listCalls,
    getTemplateCalls: () => templateCalls,
    getExportCalls: () => exportCalls,
    getImportCalls: () => importCalls,
    importRequests,
    requests
  };
}

async function dismissToasts(page: Page) {
  const close = page.getByRole("button", { name: "Đóng thông báo" });
  while (await close.count()) await close.first().click();
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
});

test("Danh mục vật tư: tải file mẫu, xuất Excel và nhập Excel hiển thị kết quả + bảng lỗi", async ({ page }) => {
  test.setTimeout(90000);
  const api = await setup(page);
  await page.goto("/dental/inventory/items");
  await expect(page.getByRole("heading", { name: "Danh sách" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải file mẫu", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập Excel", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất Excel", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tạo mới", exact: true })).toBeVisible();

  const templateDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải file mẫu", exact: true }).click();
  expect((await templateDownload).suggestedFilename()).toBe("mau-danh-sach-vat-tu-nha-khoa.xlsx");
  expect(api.getTemplateCalls()).toBe(1);
  expect(api.requests).toContain("GET /api/v1/inventory/items/template");

  const exportDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất Excel", exact: true }).click();
  expect((await exportDownload).suggestedFilename()).toMatch(/^danh-sach-vat-tu-\d{8}\.xlsx$/);
  expect(api.getExportCalls()).toBe(1);
  expect(api.requests).toContain("GET /api/v1/inventory/items/export");

  await page.getByRole("button", { name: "Nhập Excel", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Nhập danh mục vật tư từ Excel");

  const dialogTemplateDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Tải file mẫu", exact: true }).click();
  expect((await dialogTemplateDownload).suggestedFilename()).toBe("mau-danh-sach-vat-tu-nha-khoa.xlsx");
  expect(api.getTemplateCalls()).toBe(2);

  const input = dialog.getByLabel("Chọn file Excel");
  await input.setInputFiles({ name: "sai.txt", mimeType: "text/plain", buffer: Buffer.from("bad") });
  await expect(dialog.getByRole("alert")).toContainText("Chỉ chấp nhận tệp định dạng .xlsx");
  expect(api.getImportCalls()).toBe(0);

  await input.setInputFiles({ name: "qua-lon.xlsx", mimeType: xlsxType, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(dialog.getByRole("alert")).toContainText("5 MB");
  expect(api.getImportCalls()).toBe(0);

  await input.setInputFiles({ name: "danh-muc-vat-tu.xlsx", mimeType: xlsxType, buffer: Buffer.from("PK-fake-xlsx") });
  await expect(dialog).toContainText("danh-muc-vat-tu.xlsx");
  const listCallsBeforeImport = api.getListCalls();
  await dialog.getByRole("button", { name: "Nhập danh mục", exact: true }).click();

  await expect(dialog.getByText("Tổng dòng", { exact: true }).locator("xpath=..")).toContainText("3");
  await expect(dialog.getByText("Đã nhập", { exact: true }).locator("xpath=..")).toContainText("2");
  await expect(dialog.getByText("Bỏ qua", { exact: true }).locator("xpath=..")).toContainText("1");
  const table = dialog.getByRole("table");
  await expect(table.getByRole("columnheader", { name: "Dòng" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Mã" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Lỗi" })).toBeVisible();
  await expect(table).toContainText("4");
  await expect(table).toContainText("X");
  await expect(table).toContainText("Mã đã tồn tại");

  expect(api.getImportCalls()).toBe(1);
  expect(api.importRequests).toHaveLength(1);
  expect(api.importRequests[0].contentType).toContain("multipart/form-data");
  expect(api.importRequests[0].body).toContain('name="file"');
  expect(api.importRequests[0].body).toContain("PK-fake-xlsx");
  await expect.poll(() => api.getListCalls()).toBeGreaterThan(listCallsBeforeImport);
  await expect(page.getByText(/Đã nhập 2 vật tư/)).toBeVisible();

  await dismissToasts(page);
  await dialog.getByRole("button", { name: "Nhập file khác", exact: true }).click();
  await expect(dialog.getByText("Tổng dòng", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Danh mục vật tư: API 400 hiển thị alert và không refresh danh sách", async ({ page }) => {
  test.setTimeout(90000);
  const api = await setup(page, { failImport: true });
  await page.goto("/dental/inventory/items");
  await expect(page.getByRole("heading", { name: "Danh sách" })).toBeVisible();
  await expect(page.getByText("Găng tay", { exact: true })).toBeVisible();
  const listCallsBefore = api.getListCalls();

  await page.getByRole("button", { name: "Nhập Excel", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Chọn file Excel").setInputFiles({
    name: "thieu-cot.xlsx", mimeType: xlsxType, buffer: Buffer.from("PK-fake-xlsx")
  });
  await dialog.getByRole("button", { name: "Nhập danh mục", exact: true }).click();

  await expect(dialog.getByRole("alert")).toContainText("Thiếu cột bắt buộc: Mã vật tư.");
  expect(api.getImportCalls()).toBe(1);
  await expect(dialog.getByText("Tổng dòng", { exact: true })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(api.getListCalls()).toBe(listCallsBefore);
});

test("Danh mục vật tư: chỉ có inventory.read thì chỉ thấy Xuất Excel", async ({ page }) => {
  await setup(page, { user: { ...staff, roles: ["Receptionist"], permissions: ["inventory.read"] } });
  await page.goto("/dental/inventory/items");
  await expect(page.getByRole("heading", { name: "Danh sách" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất Excel", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải file mẫu", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nhập Excel", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tạo mới", exact: true })).toHaveCount(0);
});

for (const width of [390, 1440] as const) {
  test(`Danh mục vật tư Excel: axe sạch serious/critical và không tràn ngang ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page, { manyErrors: true });
    await page.goto("/dental/inventory/items");
    await expect(page.getByRole("heading", { name: "Danh sách" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tải file mẫu", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nhập Excel", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Xuất Excel", exact: true })).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);

    await page.getByRole("button", { name: "Nhập Excel", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Nhập danh mục vật tư từ Excel");
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    const overflowWithDialog = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(overflowWithDialog.scrollWidth).toBeLessThanOrEqual(overflowWithDialog.innerWidth + 1);

    const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const serious = scan.violations.filter(violation => violation.impact === "serious" || violation.impact === "critical");
    expect(serious.map(violation => `${violation.id} (${violation.impact}): ${violation.nodes.length} node(s)`)).toEqual([]);

    await dialog.getByLabel("Chọn file Excel").setInputFiles({
      name: "nhieu-loi.xlsx", mimeType: xlsxType, buffer: Buffer.from("PK-fake-xlsx")
    });
    await dialog.getByRole("button", { name: "Nhập danh mục", exact: true }).click();
    await expect(dialog.getByText("Tổng dòng", { exact: true }).locator("xpath=..")).toContainText("24");
    const errorRegion = dialog.getByRole("region", { name: "Danh sách lỗi nhập Excel" });
    await expect(errorRegion).toBeVisible();
    await expect(errorRegion.getByRole("table")).toContainText("VT-001");
    await expect(errorRegion.getByRole("table")).toContainText("VT-020");
    await expect.poll(() => errorRegion.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    const overflowWithResult = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(overflowWithResult.scrollWidth).toBeLessThanOrEqual(overflowWithResult.innerWidth + 1);

    await dismissToasts(page);
    const resultScan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const resultSerious = resultScan.violations.filter(violation => violation.impact === "serious" || violation.impact === "critical");
    expect(resultSerious.map(violation => `${violation.id} (${violation.impact}): ${violation.nodes.length} node(s)`)).toEqual([]);
  });
}
