import { test, expect } from "@playwright/test";

test("Dịch vụ – tải mẫu, nhập Excel (báo lỗi all-or-nothing) và xuất Excel", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["settings.manage", "patients.read", "invoices.read", "clinics.read"] };
  const category = { id: "cat1", name: "Khám & tư vấn", description: null, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" };
  const service = { id: "sv1", code: "KHAM-TQ", name: "Khám tổng quát", unitPrice: 150000, categoryId: "cat1", categoryName: "Khám & tư vấn",
    unit: "lần", estimatedDurationMinutes: 30, description: null, isActive: true, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" };
  const calls: string[] = [];
  let importCount = 0;
  await page.route("**/api/**", route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.method() !== "GET" || path.includes("/template") || path.includes("/export")) calls.push(path);
    if (path.endsWith("/auth/me")) return route.fulfill({ json: staff });
    if (path.endsWith("/auth/refresh-token")) return route.fulfill({ json: { accessToken: "mock", expiresIn: 900 } });
    if (path.endsWith("/notifications")) return route.fulfill({ json: { data: { items: [], unreadCount: 0 } } });
    if (path.endsWith("/services/categories")) return route.fulfill({ json: { data: [category] } });
    if (path.endsWith("/services/template")) return route.fulfill({ status: 200, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body: Buffer.from("PK-test") });
    if (path.endsWith("/services/export")) return route.fulfill({ status: 200, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body: Buffer.from("PK-export") });
    if (path.endsWith("/services/import")) {
      importCount++;
      const ok = importCount > 1;
      return route.fulfill({ json: ok
        ? { totalRows: 2, imported: 2, skipped: 0, errors: [] }
        : { totalRows: 2, imported: 0, skipped: 1, errors: [{ row: 3, code: "DV-02", message: "Đơn giá phải là số không âm." }] } });
    }
    if (path.endsWith("/services")) return route.fulfill({ json: { data: { items: [service], page: 1, pageSize: 10, totalCount: 1 } } });
    return route.fulfill({ json: [] });
  });
  await page.goto("/dental/services");
  await expect(page.getByText("Khám tổng quát", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Xuất Excel" }).click();
  await expect(page.getByText("Đã xuất bảng giá dịch vụ ra Excel.")).toBeVisible();
  expect(calls).toContain("/api/v1/services/export");

  await page.getByRole("button", { name: "Nhập Excel" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Nhập danh sách dịch vụ từ Excel");
  await dialog.getByRole("button", { name: "Tải file mẫu" }).click();
  await expect.poll(() => calls.includes("/api/v1/services/template")).toBe(true);
  const fileInput = dialog.getByLabel("Chọn file Excel");
  await fileInput.setInputFiles({ name: "dich-vu-loi.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("PK-bad") });
  await dialog.getByRole("button", { name: "Nhập dịch vụ" }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Chưa lưu dòng nào" })).toBeVisible();
  await expect(dialog).toContainText("Đơn giá phải là số không âm.");
  await dialog.getByRole("button", { name: "Nhập file khác" }).click();
  await fileInput.setInputFiles({ name: "dich-vu-ok.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("PK-ok") });
  await dialog.getByRole("button", { name: "Nhập dịch vụ" }).click();
  await expect(dialog.getByRole("status")).toContainText("Đã nhập thành công 2 dịch vụ từ Excel.");
  expect(importCount).toBe(2);
});