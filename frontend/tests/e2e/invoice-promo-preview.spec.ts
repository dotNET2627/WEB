import { test, expect } from "@playwright/test";

test("Tạo hóa đơn – xem trước giảm giá mã khuyến mãi", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["invoices.read", "invoices.create", "invoices.pay", "patients.read", "clinics.read", "settings.manage"] };
  const service = { id: "s1", code: "S1", name: "Trám răng", unitPrice: 200000, categoryId: "cat1", isActive: true, description: "" };
  const created: Record<string, unknown>[] = [];
  await page.route("**/api/**", route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let json: unknown = [];
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/services/active")) json = { data: [service] };
    if (path.endsWith("/promotions/validate")) {
      const body = req.postDataJSON();
      const valid = body.code === "VIP10";
      const discount = valid ? Math.round(body.orderAmount * 0.1) : 0;
      json = { data: valid
        ? { isValid: true, errorCode: null, message: "Mã hợp lệ", originalAmount: body.orderAmount, discountAmount: discount, finalAmount: body.orderAmount - discount }
        : { isValid: false, errorCode: "promo.not_found", message: "Mã khuyến mãi không tồn tại.", originalAmount: body.orderAmount, discountAmount: 0, finalAmount: body.orderAmount } };
    }
    if (path.endsWith("/invoices")) {
      if (req.method() === "POST") { created.push(req.postDataJSON()); json = { id: "inv1" }; }
      else json = [];
    }
    if (path.endsWith("/invoices/inv1")) {
      json = { id: "inv1", patientId: "22222222-2222-2222-2222-222222222222", patientName: "Bệnh nhân mẫu", clinicId: clinic,
        invoiceNumber: "HD-1", status: "Unpaid", subTotal: 200000, discountAmount: 20000, discountPercent: 0, discountValue: 20000,
        totalAmount: 180000, paidAmount: 0, outstandingAmount: 180000, notes: null, issuedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), lines: [], payments: [], appliedPromoCode: "VIP10" };
    }
    return route.fulfill({ json });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dental/invoices?patientId=22222222-2222-2222-2222-222222222222&patientName=B%E1%BB%87nh%20nh%C3%A2n%20m%E1%BA%ABu");
  await expect(page.getByText("Tạo hóa đơn mới")).toBeVisible();
  await page.getByLabel("Dịch vụ trong danh mục, dòng 1").selectOption("s1");
  await page.getByRole("radio", { name: "Mã khuyến mãi" }).check();
  const promoInput = page.locator("#invoice-promo-code");
  await promoInput.fill("BAD");
  await expect(page.getByRole("alert").filter({ hasText: "không tồn tại" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tạo hóa đơn", exact: true })).toBeDisabled();
  await promoInput.fill("VIP10");
  await expect(page.getByRole("status")).toContainText("Mã hợp lệ");
  await expect(page.getByRole("status")).toContainText("20.000");
  await expect(page.locator("text=Tổng cộng").locator("..")).toContainText("180.000");
  await page.screenshot({ path: "C:/Users/LENOVO/AppData/Local/Temp/opencode/invoice-promo-preview.png" });
  expect(created).toHaveLength(0);
  await page.getByRole("button", { name: "Tạo hóa đơn", exact: true }).click();
  await expect.poll(() => created.length).toBe(1);
  expect(created[0]).toMatchObject({ promoCode: "VIP10", discountAmount: 0, discountPercent: 0,
    lines: [{ serviceId: "s1", description: "Trám răng", quantity: 1, unitPrice: 200000 }] });
});

test("Tạo hóa đơn – chọn bệnh nhân vẫn hiển thị thông tin bệnh nhân", async ({ page, context, baseURL }) => {
  test.setTimeout(60000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["invoices.read", "invoices.create", "patients.read", "clinics.read"] };
  const patient = { id: "22222222-2222-2222-2222-222222222222", patientCode: "BN-01", fullName: "Nguyễn Văn A", phoneNumber: "0901234567" };
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = [];
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/services/active")) json = { data: [] };
    if (path.endsWith("/patients")) json = { items: [patient], page: 1, pageSize: 20, totalCount: 1 };
    return route.fulfill({ json });
  });
  await page.goto("/dental/invoices");
  await page.getByRole("button", { name: "+ Tạo hóa đơn mới" }).click();
  const search = page.getByPlaceholder("Tìm bệnh nhân (tên, mã, SĐT)...");
  await search.fill("Nguyễn");
  await page.getByRole("option", { name: /\[BN-01\] Nguyễn Văn A/ }).click();
  await expect(page.getByText("👤 Bệnh nhân:")).toBeVisible();
  await expect(page.getByText("Nguyễn Văn A")).toBeVisible();
  await expect(page.getByText("[BN-01]")).toBeVisible();
  await expect(page.getByText("0901234567")).toBeVisible();
  await expect(search).toHaveCount(0);
  await page.getByRole("button", { name: "Đổi bệnh nhân" }).click();
  await expect(page.getByPlaceholder("Tìm bệnh nhân (tên, mã, SĐT)...")).toBeVisible();
});
