import { test, expect } from "@playwright/test";

test("Nhà cung cấp – danh sách, thêm mới và chỉnh sửa ở giao diện mới", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["inventory.read", "inventory.import", "inventory.export", "patients.read", "clinics.read"] };
  const existing = { id: "sup1", clinicId: clinic, name: "Công ty Vật tư Y tế Việt Nam", phone: "0901234567",
    email: "lienhe@vtyte.vn", address: "Hà Nội", note: "Nhà cung cấp chính", isActive: true };
  const suppliers = [existing];
  const requests: { method: string; path: string; body: unknown }[] = [];
  await page.route("**/api/**", route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.method() !== "GET") {
      const raw = req.postData();
      requests.push({ method: req.method(), path, body: raw ? JSON.parse(raw) : null });
    }
    if (path.endsWith("/auth/me")) return route.fulfill({ json: staff });
    if (path.endsWith("/auth/refresh-token")) return route.fulfill({ json: { accessToken: "mock", expiresIn: 900 } });
    if (path.endsWith("/notifications")) return route.fulfill({ json: { data: { items: [], unreadCount: 0 } } });
    if (path.endsWith("/inventory/suppliers")) {
      if (req.method() === "POST") {
        const body = req.postDataJSON();
        const created = { ...existing, ...body, id: "sup2" };
        suppliers.push(created);
        return route.fulfill({ status: 201, json: created });
      }
      const search = (url.searchParams.get("search") ?? "").toLowerCase();
      const filtered = suppliers.filter(s => !search || s.name.toLowerCase().includes(search));
      return route.fulfill({ json: { items: filtered, page: 1, pageSize: 20, totalCount: filtered.length } });
    }
    if (path.endsWith("/inventory/suppliers/sup1")) {
      const body = req.postDataJSON();
      Object.assign(existing, body);
      return route.fulfill({ json: existing });
    }
    return route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } });
  });
  await page.goto("/dental/inventory/suppliers");
  await expect(page.getByRole("heading", { name: "Nhà cung cấp" })).toBeVisible();
  await expect(page.getByText("Công ty Vật tư Y tế Việt Nam")).toBeVisible();
  await expect(page.getByText("0901234567")).toBeVisible();

  await page.getByRole("button", { name: "Thêm nhà cung cấp" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Thêm nhà cung cấp");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Tên nhà cung cấp không được để trống.");
  await dialog.locator('[name="name"]').fill("Công ty ABC");
  await dialog.locator('[name="phone"]').fill("0912345678");
  await dialog.locator('[name="email"]').fill("abc@example.vn");
  await dialog.locator('[name="address"]').fill("TP.HCM");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Đã thêm nhà cung cấp Công ty ABC.")).toBeVisible();
  const post = requests.find(r => r.method === "POST" && r.path.endsWith("/inventory/suppliers"));
  expect(post?.body).toMatchObject({ name: "Công ty ABC", phone: "0912345678", email: "abc@example.vn", address: "TP.HCM", isActive: true });

  await page.getByRole("button", { name: "Sửa Công ty Vật tư Y tế Việt Nam" }).click();
  const editDialog = page.getByRole("dialog");
  await expect(editDialog.locator('[name="name"]')).toHaveValue("Công ty Vật tư Y tế Việt Nam");
  await editDialog.locator('[name="phone"]').fill("0999999999");
  await editDialog.getByRole("button", { name: "Lưu" }).click();
  await expect(editDialog).toHaveCount(0);
  const put = requests.find(r => r.method === "PUT" && r.path.endsWith("/inventory/suppliers/sup1"));
  expect(put?.body).toMatchObject({ name: "Công ty Vật tư Y tế Việt Nam", phone: "0999999999", isActive: true });
});
