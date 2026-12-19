import { test, expect, type Page } from "@playwright/test";

const clinicId = "11111111-1111-1111-1111-111111111111";
const staff = {
  id: "staff",
  activeClinicId: clinicId,
  fullName: "Thủ kho",
  email: "stock@example.test",
  roles: ["Receptionist"],
  assignedClinicIds: [clinicId],
  permissions: ["inventory.read", "inventory.import", "inventory.export"]
};

const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function setup(page: Page, user = staff) {
  let listCalls = 0;
  let importCalls = 0;
  const requests: string[] = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    requests.push(`${request.method()} ${path}${url.search}`);
    if (path.endsWith("/auth/refresh-token"))
      return route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: user });
    if (path.endsWith("/notifications")) return route.fulfill({ json: { data: { items: [], unreadCount: 0 } } });
    if (path.endsWith("/inventory/items")) return route.fulfill({ json: [] });
    if (path.endsWith("/inventory/alerts")) return route.fulfill({ json: { expiringBatches: [], lowStockItems: [], totalStockValue: 0 } });
    if (path.endsWith("/inventory/documents")) {
      listCalls++;
      return route.fulfill({ json: { items: [], page: 1, pageSize: 100, totalCount: 0 } });
    }
    if (path.endsWith("/inventory/documents/receipts/template") || path.endsWith("/inventory/documents/issues/template") ||
        path.endsWith("/inventory/documents/export")) {
      return route.fulfill({ status: 200, contentType: xlsxType, body: Buffer.from("PK-fake-xlsx") });
    }
    if (path.endsWith("/inventory/documents/receipts/import") || path.endsWith("/inventory/documents/issues/import")) {
      importCalls++;
      expect(request.method()).toBe("POST");
      expect(request.headers()["content-type"]).toContain("multipart/form-data");
      expect(request.postDataBuffer()?.toString("latin1")).toContain('name="file"');
      return route.fulfill({
        json: {
          totalRows: 3,
          totalGroups: 2,
          imported: 1,
          skipped: 1,
          errors: [{ row: 3, group: "PN-002", message: "Không tìm thấy vật tư đang hoạt động với mã 'VT-404' trong chi nhánh." }]
        }
      });
    }
    return route.fulfill({ json: {} });
  });
  return { getListCalls: () => listCalls, getImportCalls: () => importCalls, requests };
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
});

test("Nhập kho: tải mẫu, xuất Excel và nhập Excel có bảng lỗi", async ({ page }) => {
  const api = await setup(page);
  await page.goto("/dental/inventory/receipts");
  await expect(page.getByRole("heading", { name: "Nhập kho" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải file mẫu" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất Excel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tạo mới" })).toBeVisible();

  const templateDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải file mẫu" }).click();
  expect((await templateDownload).suggestedFilename()).toBe("mau-phieu-nhap-kho.xlsx");
  expect(api.requests.some(r => r.startsWith("GET /api/v1/inventory/documents/receipts/template"))).toBe(true);

  const exportDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất Excel" }).click();
  expect((await exportDownload).suggestedFilename()).toMatch(/^phieu-nhap-kho-\d{8}\.xlsx$/);
  expect(api.requests.some(r => r.startsWith("GET /api/v1/inventory/documents/export?kind=Receipt"))).toBe(true);

  await page.getByRole("button", { name: "Nhập Excel" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Nhập phiếu nhập kho từ Excel");
  const input = dialog.getByLabel("Chọn file Excel");
  await input.setInputFiles({ name: "sai.txt", mimeType: "text/plain", buffer: Buffer.from("bad") });
  await expect(dialog.getByRole("alert")).toContainText("Chỉ chấp nhận tệp định dạng .xlsx");
  expect(api.getImportCalls()).toBe(0);

  const listBefore = api.getListCalls();
  await input.setInputFiles({ name: "phieu-nhap.xlsx", mimeType: xlsxType, buffer: Buffer.from("PK-fake-xlsx") });
  await dialog.getByRole("button", { name: "Nhập phiếu" }).click();
  await expect(dialog.getByText("Tổng dòng", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Tổng phiếu", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Đã tạo", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Bỏ qua", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("table")).toContainText("PN-002");
  await expect(dialog.getByRole("table")).toContainText("VT-404");
  expect(api.getImportCalls()).toBe(1);
  await expect.poll(() => api.getListCalls()).toBeGreaterThan(listBefore);
  await dialog.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
});

test("Xuất kho: nhập mẫu gọi đúng endpoint issues", async ({ page }) => {
  const api = await setup(page);
  await page.goto("/dental/inventory/issues");
  await expect(page.getByRole("heading", { name: "Xuất kho" })).toBeVisible();
  const templateDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải file mẫu" }).click();
  expect((await templateDownload).suggestedFilename()).toBe("mau-phieu-xuat-kho.xlsx");
  expect(api.requests.some(r => r.startsWith("GET /api/v1/inventory/documents/issues/template"))).toBe(true);

  await page.getByRole("button", { name: "Nhập Excel" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Nhập phiếu xuất kho từ Excel");
  await dialog.getByLabel("Chọn file Excel").setInputFiles({ name: "phieu-xuat.xlsx", mimeType: xlsxType, buffer: Buffer.from("PK-fake-xlsx") });
  await dialog.getByRole("button", { name: "Nhập phiếu" }).click();
  await expect(dialog.getByText("Tổng phiếu", { exact: true })).toBeVisible();
  expect(api.getImportCalls()).toBe(1);
});

test("Kho: chỉ có quyền đọc thì ẩn nút nhập/tải mẫu, vẫn thấy Xuất Excel", async ({ page }) => {
  await setup(page, { ...staff, permissions: ["inventory.read"] });
  await page.goto("/dental/inventory/receipts");
  await expect(page.getByRole("heading", { name: "Nhập kho" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất Excel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải file mẫu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tạo mới" })).toHaveCount(0);

  await page.goto("/dental/inventory/issues");
  await expect(page.getByRole("heading", { name: "Xuất kho" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất Excel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toHaveCount(0);
});

test("Nhập kho: toolbar và dialog không tràn ngang ở 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/dental/inventory/receipts");
  await expect(page.getByRole("heading", { name: "Nhập kho" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.getByRole("button", { name: "Nhập Excel" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
