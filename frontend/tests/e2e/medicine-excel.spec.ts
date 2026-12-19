import { test, expect, type Page } from "@playwright/test";

const clinicId = "11111111-1111-1111-1111-111111111111";
const staff = {
  id: "staff",
  activeClinicId: clinicId,
  fullName: "Quản lý thuốc",
  email: "medicine@example.test",
  roles: ["Receptionist"],
  assignedClinicIds: [clinicId],
  permissions: ["prescriptions.read", "inventory.import", "inventory.adjust", "patients.read"]
};

const medicines = [
  {
    id: "med-1", name: "Amoxicillin 500mg", category: "Kháng sinh", unit: "Viên",
    route: "Uống", instructions: "Uống sau ăn", descriptionHtml: "<p>Kháng sinh</p>",
    createdAt: "2026-12-01T08:00:00Z"
  },
  {
    id: "med-2", name: "Paracetamol 500mg", category: "Giảm đau", unit: "Viên",
    route: "Uống", instructions: "Uống khi đau", descriptionHtml: "",
    createdAt: "2026-12-02T08:00:00Z"
  }
];

const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function setup(page: Page, user = staff) {
  let listCalls = 0;
  let importCalls = 0;
  const requests: string[] = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/\/$/, "");
    requests.push(`${request.method()} ${path}`);
    if (path.endsWith("/auth/refresh-token")) {
      return route.fulfill({ json: { accessToken: "test-access-token", expiresIn: 900 } });
    }
    if (path.endsWith("/auth/me")) return route.fulfill({ json: user });
    if (path.endsWith("/notifications")) return route.fulfill({ json: { data: { items: [], unreadCount: 0 } } });
    if (path.endsWith("/prescriptions/medicines")) {
      listCalls++;
      return route.fulfill({ json: medicines });
    }
    if (path.endsWith("/prescriptions/medicines/template") || path.endsWith("/prescriptions/medicines/export")) {
      return route.fulfill({ status: 200, contentType: xlsxType, body: Buffer.from("PK-fake-xlsx") });
    }
    if (path.endsWith("/prescriptions/medicines/import")) {
      importCalls++;
      expect(request.method()).toBe("POST");
      expect(request.headers()["content-type"]).toContain("multipart/form-data");
      expect(request.postDataBuffer()?.toString("latin1")).toContain('name="file"');
      return route.fulfill({
        json: {
          totalRows: 3,
          imported: 2,
          updated: 1,
          skipped: 1,
          errors: [{ row: 4, code: "TH-004", message: "Mã thuốc 'TH-004' đã được dùng cho vật tư không phải thuốc." }]
        }
      });
    }
    return route.fulfill({ json: [] });
  });
  return { getListCalls: () => listCalls, getImportCalls: () => importCalls, requests };
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
});

test("Quản lý thuốc: tải file mẫu, xuất Excel và nhập Excel có bảng lỗi", async ({ page }) => {
  const api = await setup(page);
  await page.goto("/dental/prescriptions");
  await expect(page.getByRole("heading", { name: "Quản lý thuốc" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải file mẫu" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất Excel" })).toBeVisible();

  const templateDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải file mẫu" }).click();
  expect((await templateDownload).suggestedFilename()).toBe("mau-danh-muc-thuoc-nha-khoa.xlsx");
  expect(api.requests).toContain("GET /api/v1/prescriptions/medicines/template");

  const exportDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất Excel" }).click();
  expect((await exportDownload).suggestedFilename()).toMatch(/^danh-muc-thuoc-\d{8}\.xlsx$/);
  expect(api.requests).toContain("GET /api/v1/prescriptions/medicines/export");

  await page.getByRole("button", { name: "Nhập Excel" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Nhập danh mục thuốc từ Excel");

  const input = dialog.getByLabel("Chọn file Excel");
  await input.setInputFiles({ name: "sai.txt", mimeType: "text/plain", buffer: Buffer.from("bad") });
  await expect(dialog.getByRole("alert")).toContainText("Chỉ chấp nhận tệp định dạng .xlsx");
  expect(api.getImportCalls()).toBe(0);

  await input.setInputFiles({
    name: "danh-muc-thuoc.xlsx",
    mimeType: xlsxType,
    buffer: Buffer.from("PK-fake-xlsx")
  });
  await expect(dialog).toContainText("danh-muc-thuoc.xlsx");
  const listCallsBeforeImport = api.getListCalls();
  await dialog.getByRole("button", { name: "Nhập danh mục" }).click();

  await expect(dialog.getByText("Tổng dòng")).toBeVisible();
  await expect(dialog.getByText("Đã tạo")).toBeVisible();
  await expect(dialog.getByText("Đã cập nhật")).toBeVisible();
  await expect(dialog.getByText("Bỏ qua")).toBeVisible();
  await expect(dialog.getByRole("table")).toContainText("TH-004");
  await expect(dialog.getByRole("table")).toContainText("không phải thuốc");
  expect(api.getImportCalls()).toBe(1);
  await expect.poll(() => api.getListCalls()).toBeGreaterThan(listCallsBeforeImport);

  await dialog.getByRole("button", { name: "Nhập file khác" }).click();
  await expect(dialog.getByText("Tổng dòng")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Đóng" }).click();
  await expect(dialog).toHaveCount(0);
});

test("Quản lý thuốc: chỉ có quyền đọc thì chỉ thấy Xuất Excel", async ({ page }) => {
  await setup(page, { ...staff, permissions: ["prescriptions.read"] });
  await page.goto("/dental/prescriptions");
  await expect(page.getByRole("heading", { name: "Quản lý thuốc" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xuất Excel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải file mẫu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tạo mới" })).toHaveCount(0);
});

test("Quản lý thuốc: toolbar và dialog không tràn ngang ở 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/dental/prescriptions");
  await expect(page.getByRole("heading", { name: "Quản lý thuốc" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  await page.getByRole("button", { name: "Nhập Excel" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const dialogOverflow = await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1);
  expect(dialogOverflow).toBe(true);
  const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(pageOverflow).toBe(true);
});
