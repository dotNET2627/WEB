import { test, expect } from "@playwright/test";

test("Xuất chung thuốc theo đơn, thuốc bán thêm và dụng cụ trong một phiếu", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const patientId = "22222222-2222-2222-2222-222222222222";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["inventory.read", "inventory.export", "patients.read",
      "prescriptions.read", "prescriptions.dispense", "clinics.read"] };
  const patient = { id: patientId, patientCode: "TEST-01", fullName: "Bệnh nhân mẫu", clinics: [{id: clinic}],
    dateOfBirth: "2000-01-01", verificationStatus: "Verified" };
  const line = { name: "Thuốc mẫu", unit: "Viên", quantity: 7, inventoryItemId: "a" };
  const rx = { id: "rx1", code: "RX-TEST", patientId, diagnosis: "Kiểm thử", createdAt: "2026-04-01T08:00:00Z",
    status: "Draft", canEditDraft: true, stockPosted: false, lines: [line] };
  const medicine = { itemId: "a", itemName: line.name, unit: "Viên", unitCost: 100, batchId: "drug",
    batchNumber: "LO-01", expirationDate: "2099-01-01", receivedDate: "2020-01-01", available: 10 };
  const supply = { ...medicine, itemId: "s", itemName: "Dây cung", unit: "Cái", unitCost: 5000, batchId: "wire", batchNumber: "LO-02" };
  let deleted = false;
  let requests = 0;
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname.replace(/\/$/, "");
    let json: unknown = [];
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/patients/" + patientId)) json = patient;
    if (path.endsWith("/patients/" + patientId + "/prescriptions"))
      json = { items: deleted ? [] : [rx], page: 1, pageSize: 10, totalCount: deleted ? 0 : 1 };
    if (path.endsWith("/material-lots")) json = new URL(route.request().url()).searchParams.has("medicines") ? [medicine] : [supply];
    if (path.endsWith("/documents/issues") && route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({ patientId, purpose: "Procedure",
        lines: [{ itemId:"a", batchId:"drug", quantity:7, prescriptionId:"rx1" },
          {itemId:"s", batchId:"wire", quantity:1}, {itemId:"a", batchId:"drug", quantity:2}] });
      requests++;
      rx.stockPosted = true;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith("/prescriptions/rx1") && route.request().method() === "DELETE") {
      deleted = true;
      return route.fulfill({ status: 204 });
    }
    const doc = { id: rx.id, patientId, status: "Posted", externalReference: "LO-01, LO-02", kind: "Issue",
      issuePurpose: "Procedure", createdAt: rx.createdAt, patientName: patient.fullName,
      lines: [{...medicine, quantity:7}, {...supply, quantity:1}, {...medicine, quantity:2}] };
    if (path.endsWith("/documents/rx1")) json = doc;
    if (path.endsWith("/documents")) json = { items: rx.stockPosted ? [doc] : [], pageSize: 100, totalCount: requests };
    return route.fulfill({ json });
  });
  await page.goto("/dental/patients/" + patientId + "?tab=prescriptions");
  await expect(page.getByRole("columnheader", {name: "Thao tác"})).toBeVisible();
  await expect(page.getByRole("columnheader", {name: "Xuất kho"})).toHaveCount(0);
  await page.getByRole("button", { name: "Sửa đơn thuốc" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Chỉnh sửa đơn thuốc");
  await dialog.getByRole("button", {name: "Đóng", exact: true}).last().click();
  await page.getByRole("button", { name: "Dụng cụ vật liệu", exact: true }).click();
  const pending = page.getByRole("form", {name: "Phiếu xuất kho"});
  await expect(pending).toContainText("Thuốc mẫu");
  await pending.getByRole("button", {name:"Thêm dụng cụ"}).click();
  await pending.getByLabel("Tên dụng cụ 1").selectOption("s");
  await pending.getByRole("button", {name:"Thêm thuốc"}).click();
  await pending.getByLabel("Tên thuốc 2").selectOption("a");
  await expect(pending.getByLabel("SL xuất 2")).toHaveAttribute("max", "3");
  await pending.getByLabel("SL xuất 2").fill("2");
  await expect(pending.locator("tfoot")).toContainText("5.900");
  expect(requests).toBe(0);
  await pending.getByRole("button", {name: "Xuất kho", exact:true}).click();
  await expect(dialog).toContainText("Thuốc mẫu × 7 Viên");
  await expect(dialog).toContainText("Dây cung × 1 Cái");
  await dialog.getByRole("button", {name: "Xác nhận", exact:true}).click();
  await page.getByRole("button", {name: "LO-01, LO-02"}).click();
  await expect(pending).not.toContainText("Thuốc mẫu");
  await expect(dialog).toContainText("Phiếu xuất · LO-01, LO-02");
  await expect(dialog).toContainText("7 Viên");
  await expect(dialog).toContainText("Dây cung");
  expect(requests).toBe(1);
  await page.goto("/dental/patients/" + patientId + "?tab=prescriptions");
  await page.getByRole("button", {name: "Xóa đơn thuốc"}).click();
  await expect(dialog).toContainText("hoàn về đúng lô");
  await dialog.getByRole("button", {name: "Xóa đơn thuốc", exact: true}).click();
  await expect(page.getByText("Chưa có đơn thuốc", {exact: true})).toBeVisible();
  expect(deleted).toBe(true);
});

test("Xuất dụng cụ từ hồ sơ bệnh nhân dùng chung phiếu và lô với Xuất kho", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const patientId = "22222222-2222-2222-2222-222222222222";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["inventory.export", "inventory.read", "patients.read",
      "prescriptions.read", "prescriptions.dispense", "clinics.read"] };
  const patient = { id: patientId, patientCode: "TEST-01", fullName: "Bệnh nhân mẫu", clinics: [{id: clinic}],
    dateOfBirth: "2000-01-01", verificationStatus: "Verified" };
  const lot = { itemId: "a", itemName: "Mắc cài", itemCode: "MC", unit: "Bộ", batchId: "b",
    batchNumber: "NK-01", available: 4, unitCost: 300000, expirationDate: "2099-01-01", receivedDate: "2020-01-01" };
  const wire = { ...lot, itemId: "c", itemName: "Dây cung", itemCode: "DC", batchId: "c1", batchNumber: "NK-02" };
  const lots = [lot, wire, { ...wire, batchId: "c2", batchNumber: "NK-03", available: 8, unitCost: 50000,
    expirationDate: "2099-02-01", receivedDate: "2021-01-01" }];
  const issues: Record<string, unknown>[] = [];
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let json: unknown = [];
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/patients/" + patientId)) json = patient;
    if (path.endsWith("/prescriptions")) json = { items: [], totalCount: 0 };
    if (path.endsWith("/material-lots")) json = lots;
    if (path.endsWith("/documents")) {
      if (url.searchParams.has("patientId")) expect(url.searchParams.get("patientId")).toBe(patientId);
      json = { items: issues, page: 1, pageSize: 100, totalCount: issues.length };
    }
    if (path.endsWith("/documents/issues")) {
      const body = route.request().postDataJSON();
      const doc = { ...body, id: "doc", patientName: patient.fullName, kind: "Issue", status: "Posted",
        issuePurpose: body.purpose, lines: body.lines.map((line: { batchId: string }) =>
          ({ ...lots.find(l => l.batchId === line.batchId), ...line })) };
      issues.push(doc);
      json = doc;
    }
    if (path.endsWith("/documents/doc")) json = issues[0];
    return route.fulfill({ json });
  });
  await page.goto("/dental/patients/" + patientId + "?tab=prescriptions");
  const tab = page.getByRole("button", { name: "Dụng cụ vật liệu", exact: true });
  await expect(tab.locator("xpath=preceding-sibling::button[1]")).toHaveText("Đơn thuốc");
  await tab.click();
  const dialog = page.getByRole("form", { name: "Phiếu xuất kho" });
  await expect(dialog.getByRole("columnheader", { name: "Số lô" })).toHaveCount(0);
  await expect(dialog.getByLabel("Lô xuất")).toHaveValue("");
  await dialog.getByRole("button", {name: "Thêm dụng cụ"}).click();
  await dialog.getByLabel("Tên dụng cụ 1").selectOption("a");
  await expect(dialog.getByLabel("Tên dụng cụ 1").locator("option:checked")).toHaveText("Mắc cài");
  await expect(dialog.getByLabel("Lô xuất 1")).toHaveValue("NK-01");
  await expect(dialog.getByLabel("Lô xuất 1")).not.toBeEditable();
  await dialog.getByLabel("SL xuất 1").fill("5");
  const save = dialog.getByRole("button", {name:"Xuất kho", exact:true});
  await save.click();
  expect(issues).toHaveLength(0);
  await dialog.getByLabel("SL xuất 1").fill("2");
  await expect(dialog.locator("tfoot")).toContainText("600.000");
  await dialog.getByRole("button", {name: "Thêm dụng cụ"}).click();
  await dialog.getByLabel("Tên dụng cụ 2").selectOption("c");
  const batch = dialog.getByLabel("Lô xuất 2");
  await expect(batch).toHaveValue("c1");
  await expect(batch.locator("option")).toHaveCount(2);
  await batch.selectOption("c2");
  await expect(dialog.getByLabel("Lô xuất 1")).toHaveValue("NK-01");
  await expect(dialog.getByLabel("SL xuất 2")).toHaveAttribute("max", "8");
  await expect(dialog.locator("tfoot")).toContainText("650.000");
  await dialog.locator("summary").click();
  await dialog.locator('textarea[name="note"]').fill("Kiểm tra vật liệu");
  await save.click();
  await page.getByRole("dialog").getByRole("button", {name: "Xác nhận", exact:true}).click();
  const ref = page.getByRole("button", { name: "NK-01, NK-03" });
  await expect(ref).toBeVisible();
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({patientId, purpose: "Procedure", externalReference: "NK-01, NK-03",
    lines: [{itemId: "a", batchId: "b", quantity: 2}, {itemId: "c", batchId: "c2", quantity: 1}]});
  await ref.click();
  await expect(page.getByRole("dialog")).toContainText("2 Bộ");
  await page.goto("/dental/inventory/issues");
  await expect(ref).toBeVisible();
  await expect(page.getByText("Bệnh nhân mẫu", {exact:true})).toBeVisible();
  await ref.click();
  await expect(page.getByRole("dialog")).toContainText("NK-01");
  await expect(page.getByRole("dialog")).toContainText("NK-03");
});

test("Xuất thuốc trực tiếp cho bệnh nhân không cần tạo đơn", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const patientId = "22222222-2222-2222-2222-222222222222";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["inventory.read", "inventory.export", "patients.read",
      "prescriptions.read", "prescriptions.dispense", "clinics.read"] };
  const patient = { id: patientId, patientCode: "TEST-01", fullName: "Bệnh nhân mẫu", clinics: [{id: clinic}],
    dateOfBirth: "2000-01-01", verificationStatus: "Verified" };
  const medicine = { itemId: "m", itemName: "Thuốc mẫu", isMedicine: true, unit: "Viên", quantity: 12,
    batchNumber: "L-1", unitCost: 100 };
  const doc = { id: "manual", patientId, patientName: patient.fullName, kind: "Issue", status: "Posted",
    issuePurpose: "Procedure", postingDate: "2026-12-14", externalReference: "test123", lines: [medicine] };
  const writes: string[] = [];
  await page.route("**/api/**", route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let json: unknown = [];
    if (req.method() !== "GET" && /inventory|prescriptions/.test(path)) writes.push(path);
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/patients/" + patientId)) json = patient;
    if (path.endsWith("/prescriptions")) json = { items: [], totalCount: 0 };
    if (path.endsWith("/material-lots") && new URL(req.url()).searchParams.get("medicines") === "true")
      json = [{ ...medicine, batchId: "b", available: 5, receivedDate: "2020-01-01", expirationDate: "2099-01-01" }];
    if (path.endsWith("/documents")) json = {items: [doc], page: 1, pageSize: 100, totalCount: 1};
    if (path.endsWith("/documents/manual")) json = doc;
    if (path.endsWith("/documents/issues")) {
      expect(req.postDataJSON()).toMatchObject({ patientId, purpose: "Procedure", externalReference: "L-1",
        lines: [{itemId: "m", batchId: "b", quantity: 3}] });
      json = doc;
    }
    return route.fulfill({json});
  });
  await page.goto("/dental/patients/" + patientId + "?tab=prescriptions");
  await expect(page.getByText("Chưa có đơn thuốc", {exact:true})).toBeVisible();
  await expect(page.getByText("Thuốc xuất sử dụng")).toHaveCount(0);
  await page.getByRole("button", {name: "Dụng cụ vật liệu", exact: true}).click();
  await expect(page.getByText("test123")).toHaveCount(1);
  await expect(page.getByText("Thuốc mẫu")).toBeVisible();
  await expect(page.getByText("12 Viên")).toBeVisible();
  expect(writes).toEqual([]);
  const dialog = page.getByRole("form", { name: "Phiếu xuất kho" });
  await dialog.getByRole("button", {name: "Thêm thuốc"}).click();
  await dialog.getByLabel("Tên thuốc 1").selectOption("m");
  await expect(dialog.getByLabel("Lô xuất 1")).toHaveValue("L-1");
  await dialog.getByLabel("SL xuất 1").fill("3");
  await dialog.getByRole("button", {name: "Xuất kho", exact:true}).click();
  await page.getByRole("dialog").getByRole("button", {name: "Xác nhận", exact:true}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(writes).toEqual(["/api/v1/inventory/documents/issues"]);
});


test("Kho vật tư – danh sách, tồn, nhập nhiều dòng và xuất", async ({ page, context, baseURL }) => {
  test.setTimeout(110000);
  page.setDefaultTimeout(15000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["inventory.read", "inventory.import",
      "inventory.export", "inventory.adjust", "patients.read", "clinics.read"] };
  const common = { company: "ABC", category: "Vật liệu", unit: "Hộp", minimumStock: 1, createdAt: "2025-01-15T06:00:00Z",
    totalQuantityOnHand: 15, isActive: true };
  const items = [{ ...common, id: "a", code: "A", name: "Găng tay" }, { ...common, id: "b", code: "B", name: "Khẩu trang" }];
  const batch = (itemId: string, id: string, batchNumber: string, quantityOnHand: number) => ({
    id, clinicId: clinic, inventoryItemId: itemId, batchNumber, quantityOnHand, unitCost: 100,
    expirationDate: "2027-02-01", isExpired: false, isExpiringSoon: false, createdAt: "2025-01-15T06:00:00Z"
  });
  const batchesFor: Record<string, unknown[]> = {
    a: [batch("a", "a1", "LA-01", 5), batch("a", "a2", "LA-02", 10)],
    b: [batch("b", "b1", "LB-01", 8)]
  };
  const receipts: Record<string, unknown>[] = [], issues: Record<string, unknown>[] = [];
  await page.route("**/api/**", route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const paged = (items: unknown[]) => ({ items, page: 1, pageSize: 100, totalCount: items.length });
    let json: unknown = paged([]);
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    const batches = path.match(/\/inventory\/items\/([^/]+)\/batches$/);
    if (batches) json = batchesFor[batches[1]] ?? [];
    if (path.endsWith("/inventory/items")) {
      if (req.method() === "POST") items.push({ ...common, ...req.postDataJSON(), id: "c" });
      json = req.method() === "POST" ? { id: "c" } : items;
    }
    if (path.endsWith("/documents/balances")) json = [{ itemId: "a", imported: 20, exported: 4, disposed: 1, remaining: 15 }];
    if (path.endsWith("/documents/batch-quantities")) json = { a: 2, b: 4 };
    if (path.endsWith("/documents")) json = paged(url.searchParams.get("kind") === "Receipt" ? receipts : issues);
    if (path.endsWith("/documents/receipts") || path.endsWith("/documents/issues")) {
      const body = req.postDataJSON();
      const kind = path.endsWith("/receipts") ? "Receipt" : "Issue";
      const doc = { ...body, id: "doc", kind, lines: body.lines.map((l: { itemId: string }) =>
        ({ itemName: items.find(i => i.id === l.itemId)?.name, unitCost: 100, batchId: l.itemId, ...l })) };
      (kind === "Receipt" ? receipts : issues).push(doc);
      json = doc;
    }
    if (path.endsWith("/documents/doc")) json = receipts[0];
    return route.fulfill({ json });
  });
  await page.goto("/dental/inventory");
  await expect(page).toHaveURL(/inventory\/items$/);
  const create = page.getByRole("button", { name: "Tạo mới" });
  const save = page.getByRole("button", { name: "Lưu", exact: true });
  await expect(page.getByText("Găng tay", { exact: true })).toBeVisible();
  await create.click();
  const dialog = page.getByRole("dialog");
  for (const [field, text] of Object.entries({ code: "C", name: "Khay", unit: "Cái", category: "Dụng cụ", company: "Mẫu" }))
    await dialog.locator('[name="' + field + '"]').fill(text);
  await save.click();
  await page.getByLabel("Công ty", { exact: true }).selectOption("Mẫu");
  await expect(page.getByText("Khay", { exact: true })).toBeVisible();
  await expect(page.getByText("Găng tay", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Tồn kho", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tồn kho" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Găng tay" })).toContainText("15");
  await page.getByRole("link", { name: "Nhập kho", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nhập kho" })).toBeVisible();
  await create.click();
  await dialog.getByLabel("Lô nhập").fill("NK-1");
  await dialog.locator('[name="paid"]').selectOption("no");
  await dialog.getByRole("button", { name: "Thêm dụng cụ" }).click();
  for (const [n,id] of [[1,"a"],[2,"b"]] as const) {
    await dialog.getByLabel("Tên dụng cụ " + n).selectOption(id);
    await dialog.getByLabel("Số lượng " + n).fill(String(n * 2));
    await dialog.getByLabel("Đơn giá " + n).fill("10000");
  }
  await expect(dialog.locator("tfoot")).toContainText("60.000");
  await dialog.locator('input[type="file"]').setInputFiles({ name:"test.png", mimeType:"image/png",
    buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAOjNqP8AAAAASUVORK5CYII=", "base64") });
  await save.click();
  await expect(page.getByRole("row").filter({ hasText: "NK-1" })).toContainText("Chưa thanh toán");
  expect(receipts[0].imageDataUrl).toMatch(/^data:image\/png/);
  await page.getByRole("button", { name: "Chi tiết", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "NK-1" })).toHaveCount(2);
  await page.getByRole("button", { name: "NK-1" }).first().click();
  await expect(dialog.getByAltText("Ảnh phiếu nhập")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Xuất kho", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Xuất kho" })).toBeVisible();
  await create.click();
  await dialog.getByLabel("Tên dụng cụ 1").selectOption("a");
  await expect(dialog.getByLabel("Tên dụng cụ 1").locator("option:checked")).toHaveText("Găng tay");
  const firstLot = dialog.getByLabel("Lô xuất 1");
  await expect(firstLot.locator("option")).toHaveCount(3);
  await expect(firstLot).toHaveValue("");
  await dialog.getByLabel("Số lượng 1").fill("2");
  await save.click();
  expect(issues).toHaveLength(0);
  await firstLot.selectOption("a2");
  await dialog.getByRole("button", { name: "Thêm dụng cụ" }).click();
  await dialog.getByLabel("Tên dụng cụ 2").selectOption("b");
  await expect(dialog.getByLabel("Lô xuất 2")).toHaveValue("LB-01 · còn 8 · HSD 01/02/2027");
  await dialog.getByLabel("Số lượng 2").fill("2");
  await save.click();
  await expect(page.getByRole("button", { name: "LA-02, LB-01" })).toBeVisible();
  expect(issues[0].externalReference).toBe("LA-02, LB-01");
  expect(issues[0].lines).toMatchObject([{ itemId: "a", batchId: "a2", quantity: 2 }, { itemId: "b", batchId: "b1", quantity: 2 }]);
  await page.getByRole("button", { name: "Chi tiết", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "Khẩu trang" })).toHaveCount(1);
  await expect(page.getByText(/excel/i)).toHaveCount(0);
});

test("Nhập kho – chặn input ngoại lệ và báo lỗi rõ ràng", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["inventory.read", "inventory.import", "inventory.export", "patients.read", "clinics.read"] };
  const common = { clinicId: clinic, category: "Vật liệu", unit: "Hộp", minimumStock: 1, createdAt: "2025-01-15T06:00:00Z",
    totalQuantityOnHand: 0, isActive: true };
  const items = [{ ...common, id: "a", code: "A", name: "Găng tay" }, { ...common, id: "b", code: "B", name: "Khẩu trang" }];
  const receipts: Record<string, unknown>[] = [];
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  await page.route("**/api/**", route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const paged = (rows: unknown[]) => ({ items: rows, page: 1, pageSize: 100, totalCount: rows.length });
    let json: unknown = paged([]);
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/inventory/items")) json = items;
    if (path.endsWith("/documents")) json = paged(receipts);
    if (path.endsWith("/documents/receipts")) {
      const body = req.postDataJSON();
      const doc = { ...body, id: "receipt-1", kind: "Receipt", status: "Posted",
        lines: body.lines.map((line: { itemId: string }) => ({ ...line, itemName: items.find(i => i.id === line.itemId)?.name, unit: "Hộp", batchId: "b-" + line.itemId })) };
      receipts.push(doc);
      json = doc;
    }
    return route.fulfill({ json });
  });
  await page.goto("/dental/inventory/receipts");
  await page.getByRole("button", { name: "Tạo mới" }).click();
  const dialog = page.getByRole("dialog");
  const alert = dialog.getByRole("alert");
  const save = dialog.getByRole("button", { name: "Lưu", exact: true });
  const lotInput = dialog.getByLabel("Lô nhập");
  await lotInput.fill("   ");
  await dialog.getByLabel("Tên dụng cụ 1").selectOption("a");
  await dialog.getByLabel("Số lượng 1").fill("2");
  await dialog.getByLabel("Đơn giá 1").fill("10000");
  await save.click();
  await expect(alert).toContainText("Vui lòng nhập mã lô.");
  expect(receipts).toHaveLength(0);

  await lotInput.fill("NK-1");
  await dialog.getByLabel("Số lượng 1").fill("1.5");
  await save.click();
  await expect(alert).toContainText("Số lượng dòng 1 phải là số nguyên");
  await dialog.getByLabel("Số lượng 1").fill("2");
  await dialog.getByLabel("Đơn giá 1").fill("-1");
  await save.click();
  await expect(alert).toContainText("Đơn giá dòng 1");
  await dialog.getByLabel("Đơn giá 1").fill("");
  await save.click();
  await expect(alert).toContainText("Đơn giá dòng 1");

  await dialog.getByRole("button", { name: "Thêm dụng cụ" }).click();
  await expect(dialog.getByLabel("Tên dụng cụ 2").locator('option[value="a"]')).toBeDisabled();
  await dialog.getByLabel("Tên dụng cụ 2").selectOption("b");
  await dialog.getByLabel("Số lượng 2").fill("4");
  await dialog.getByLabel("Đơn giá 2").fill("10000");
  await dialog.getByLabel("Đơn giá 1").fill("10000.5");

  const dateInput = dialog.locator('input[type="date"]').first();
  await dateInput.fill("2999-01-01");
  await save.click();
  await expect(alert).toContainText("Ngày nhập không hợp lệ.");
  await dateInput.fill(today);
  await dialog.getByLabel("Hạn sử dụng 1").fill("2020-01-01");
  await save.click();
  await expect(alert).toContainText("Hạn sử dụng dòng 1 đã hết hạn.");
  await dialog.getByLabel("Hạn sử dụng 1").fill("");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "bad.png", mimeType: "image/png",
    buffer: Buffer.from("not-an-image") });
  await expect(alert).toContainText("Ảnh phải là tệp PNG hoặc JPEG hợp lệ.");
  expect(receipts).toHaveLength(0);

  await save.click();
  await expect(page.getByRole("button", { name: "NK-1" })).toBeVisible();
  expect(receipts).toHaveLength(1);
  expect(receipts[0].lines).toMatchObject([
    { itemId: "a", batchNumber: "NK-1", quantity: 2, unitCost: 10000.5, expirationDate: "9999-12-31" },
    { itemId: "b", batchNumber: "NK-1", quantity: 4, unitCost: 10000, expirationDate: "9999-12-31" }
  ]);
});

test("Cảnh báo lô hết hạn và xác nhận hủy lô", async ({ page, context, baseURL }) => {
  test.setTimeout(90000);
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! }
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const staff = { id: "staff", activeClinicId: clinic, fullName: "Demo", email: "demo@example.test",
    roles: ["SuperAdmin"], assignedClinicIds: [clinic], permissions: ["inventory.read", "inventory.import", "inventory.export", "patients.read", "clinics.read"] };
  const item = { id: "a", clinicId: clinic, code: "A", name: "Găng tay", category: "Vật liệu", unit: "Hộp", minimumStock: 1,
    totalQuantityOnHand: 5, isActive: true, createdAt: "2025-01-15T06:00:00Z" };
  const expired = { batchId: "a1", inventoryItemId: "a", itemCode: "A", itemName: "Găng tay", unit: "Hộp", batchNumber: "LA-01",
    expirationDate: "2020-01-01", quantityOnHand: 5, unitCost: 100, daysUntilExpiration: -365, isExpired: true };
  let alerts = { totalInventoryValuation: 0, totalActiveItems: 1, lowStockCount: 0, expiringSoonCount: 0, expiredCount: 1,
    lowStockItems: [], expiringBatches: [expired] };
  const issues: Record<string, unknown>[] = [];
  await page.route("**/api/**", route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const paged = (rows: unknown[]) => ({ items: rows, page: 1, pageSize: 100, totalCount: rows.length });
    let json: unknown = paged([]);
    if (path.endsWith("/auth/me")) json = staff;
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/inventory/items")) json = [item];
    if (path.endsWith("/inventory/alerts")) json = alerts;
    if (path.endsWith("/documents/balances")) json = [{ itemId: "a", imported: 5, exported: 0, disposed: 0, remaining: 5 }];
    if (path.endsWith("/documents")) json = paged(issues);
    if (path.endsWith("/documents/issues")) {
      const body = req.postDataJSON();
      issues.push({ ...body, id: "issue-1", kind: "Issue", status: "Posted", issuePurpose: body.purpose });
      alerts = { ...alerts, expiredCount: 0, expiringBatches: [] };
      json = issues[0];
    }
    return route.fulfill({ json });
  });
  await page.goto("/dental/inventory/items");
  await expect(page.getByText("Có 1 lô hàng đã hết hạn (5 đơn vị) cần xử lý.")).toBeVisible();
  await page.getByRole("link", { name: "Xem lô hết hạn" }).click();
  await expect(page).toHaveURL(/\/dental\/inventory\/stock$/);
  const row = page.getByRole("row").filter({ hasText: "LA-01" });
  await expect(row).toContainText("Găng tay");
  await expect(row).toContainText("Quá hạn 365 ngày");
  await row.getByRole("button", { name: "Xác nhận hủy lô" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Xác nhận hủy lô hết hạn");
  await expect(dialog).toContainText("5 Hộp");
  const reason = dialog.locator("textarea");
  await expect(reason).toHaveValue("Hết hạn sử dụng");
  await reason.fill("");
  await dialog.getByRole("button", { name: "Xác nhận hủy", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Vui lòng nhập lý do hủy lô.");
  expect(issues).toHaveLength(0);
  await reason.fill("Hết hạn sử dụng");
  await dialog.getByRole("button", { name: "Xác nhận hủy", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Có 1 lô hàng đã hết hạn")).toHaveCount(0);
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({ purpose: "Disposal", note: "Hết hạn sử dụng", externalReference: "LA-01",
    lines: [{ itemId: "a", batchId: "a1", quantity: 5 }] });
});
