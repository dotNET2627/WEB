import { test, expect } from "@playwright/test";

const clinic = "11111111-1111-1111-1111-111111111111";
const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
  roles: ["SuperAdmin"], assignedClinicIds: [clinic],
  permissions: ["inventory.read", "inventory.import", "inventory.export", "patients.read", "clinics.read"] };
const common = { clinicId: clinic, category: "Vật liệu", unit: "Hộp", minimumStock: 1,
  isActive: true, createdAt: "2025-01-15T06:00:00Z" };
const items = [
  { ...common, id: "a", code: "A", name: "Găng tay", totalQuantityOnHand: 5 },
  { ...common, id: "b", code: "B", name: "Khẩu trang", totalQuantityOnHand: 0 },
  { ...common, id: "c", code: "C", name: "Kim tiêm", totalQuantityOnHand: 0 }
];
const batch = (itemId: string, id: string, batchNumber: string, quantityOnHand: number) => ({
  id, clinicId: clinic, inventoryItemId: itemId, batchNumber, quantityOnHand, unitCost: 100,
  expirationDate: "2027-02-01", isExpired: false, isExpiringSoon: false, createdAt: "2025-01-15T06:00:00Z"
});
const batchesFor: Record<string, unknown[]> = {
  a: [batch("a", "a1", "LA-01", 5), batch("a", "a2", "LA-02", 0)],
  b: [],
  c: []
};
const alerts = { totalInventoryValuation: 0, totalActiveItems: 2, lowStockCount: 0, expiringSoonCount: 0, expiredCount: 0,
  lowStockItems: [], expiringBatches: [] };

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
});

test("Phiếu xuất chỉ cho chọn vật tư còn lô khả dụng và bắt buộc số lượng", async ({ page }) => {
  const issues: Record<string, unknown>[] = [];
  await page.route("**/api/**", route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let json: unknown = [];
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/inventory/items")) json = items;
    if (path.endsWith("/inventory/alerts")) json = alerts;
    const batches = path.match(/\/inventory\/items\/([^/]+)\/batches$/);
    if (batches) json = batchesFor[batches[1]] ?? [];
    if (path.endsWith("/inventory/documents")) json = { items: issues, page: 1, pageSize: 100, totalCount: issues.length };
    if (path.endsWith("/inventory/documents/issues") && req.method() === "POST") {
      const body = req.postDataJSON();
      json = { ...body, id: "issue-1", kind: "Issue", status: "Posted", number: "PX-1" };
      issues.push(json as Record<string, unknown>);
    }
    return route.fulfill({ json });
  });
  await page.goto("/dental/inventory/issues");
  await expect(page.getByRole("heading", { name: "Xuất kho" })).toBeVisible();
  await page.getByRole("button", { name: "Tạo mới" }).click();
  const dialog = page.getByRole("dialog");
  const itemSelect = dialog.getByLabel("Tên dụng cụ 1");
  await expect(itemSelect.locator('option[value="a"]')).toHaveCount(1);
  await expect(itemSelect.locator('option[value="b"]')).toHaveCount(0);
  await expect(itemSelect.locator('option[value="c"]')).toHaveCount(0);

  await itemSelect.selectOption("a");
  await expect(dialog.getByLabel("Lô xuất 1")).toHaveValue("LA-01 · còn 5 · HSD 01/02/2027");
  const save = dialog.getByRole("button", { name: "Lưu", exact: true });
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("Số lượng dòng 1 phải là số nguyên");
  await dialog.getByLabel("Số lượng 1").fill("0");
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("Số lượng dòng 1 phải là số nguyên");
  expect(issues).toHaveLength(0);

  await dialog.getByLabel("Số lượng 1").fill("2");
  await dialog.locator('textarea[name="note"]').fill("Xuất sử dụng");
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({ purpose: "Procedure", note: "Xuất sử dụng",
    lines: [{ itemId: "a", batchId: "a1", quantity: 2 }] });
});
