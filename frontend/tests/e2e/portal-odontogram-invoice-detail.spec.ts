import { test, expect, type Page } from "@playwright/test";

async function mockBase(page: Page, baseURL: string | undefined) {
  await page.context().addCookies([{ name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({ json: { fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" } }));
  await page.route("**/api/portal/medical-history", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
}

test("Sơ đồ răng giống Clinic: 5 mặt giải phẫu, thống kê, đổi răng sữa và xem chi tiết răng", async ({ page, baseURL }) => {
  await mockBase(page, baseURL);
  await page.route("**/api/portal/odontogram", (route) =>
    route.fulfill({
      json: [
        { toothNumber: 11, condition: "Caries", surfaces: ["O", "M"], note: "Cần trám" },
        { toothNumber: 46, condition: "Implant", surfaces: [], note: "Trụ Implant Straumann" },
        { toothNumber: 14, condition: "Bridge", surfaces: ["O"], note: "Cầu răng sứ 3 đơn vị" },
      ],
    }));
  await page.goto("/portal/records");

  await expect(page.getByRole("heading", { name: "Sơ đồ răng giải phẫu 5 mặt (FDI Dental Chart)" })).toBeVisible();
  await expect(page.getByText("HÀM TRÊN (Maxillary Arch)")).toBeVisible();
  await expect(page.getByText("HÀM DƯỚI (Mandibular Arch)")).toBeVisible();
  await expect(page.getByText("Mặt phẳng cắn (Occlusal Plane)")).toBeVisible();

  const tooth11 = page.getByRole("button", { name: /Răng số 11:/ });
  await expect(tooth11).toBeVisible();
  await expect(tooth11.locator("svg polygon")).toHaveCount(5);
  await expect(page.getByRole("button", { name: /^Răng số/ })).toHaveCount(32);
  await expect(page.getByText("Sâu răng (Caries)")).toBeVisible();
  await expect(page.getByText("Implant", { exact: true }).first()).toBeVisible();

  await tooth11.click();
  await expect(page.getByText("Răng 11 · Răng cửa giữa trên phải")).toBeVisible();
  await expect(page.getByText("Tình trạng: Sâu răng")).toBeVisible();
  await expect(page.getByText("Mặt răng: mặt nhai, mặt gần").first()).toBeVisible();
  await expect(page.getByText("Ghi chú: Cần trám").first()).toBeVisible();

  await page.getByRole("button", { name: "Răng sữa trẻ em (20 răng)" }).click();
  await expect(page.getByRole("button", { name: /^Răng số/ })).toHaveCount(20);
  await expect(page.getByRole("button", { name: /Răng số 51:/ })).toBeVisible();
  await page.getByRole("button", { name: "Răng vĩnh viễn (32 răng)" }).click();
  await expect(page.getByRole("button", { name: /^Răng số/ })).toHaveCount(32);
});

test("Hóa đơn: xem chi tiết dịch vụ, giảm giá và tổng thanh toán", async ({ page, baseURL }) => {
  await mockBase(page, baseURL);
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({
      json: {
        items: [{
          id: "invoice-1",
          invoiceNumber: "HD-SECRET-001",
          status: "Unpaid",
          totalAmount: 650000,
          outstandingAmount: 650000,
          subTotal: 700000,
          discountAmount: 50000,
          notes: "Ghi chú kiểm thử",
          issuedAt: "2026-12-18T09:00:00+07:00",
          lines: [
            { description: "Trám răng Composite", quantity: 1, unitPrice: 500000, amount: 500000, toothNumber: "46" },
            { description: "Cạo vôi + đánh bóng", quantity: 1, unitPrice: 200000, amount: 200000, toothNumber: null },
          ],
        }],
        page: 1, pageSize: 20, totalCount: 1,
      },
    }));
  await page.goto("/portal/invoices");
  await expect(page.getByText("650.000 đ").first()).toBeVisible();
  await expect(page.getByText("HD-SECRET-001")).toHaveCount(0);

  await page.getByRole("button", { name: "Xem chi tiết" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Chi tiết hóa đơn" })).toBeVisible();
  await expect(dialog.getByText("Trám răng Composite")).toBeVisible();
  await expect(dialog.getByText(/Răng 46/)).toBeVisible();
  await expect(dialog.getByText("Cạo vôi + đánh bóng")).toBeVisible();
  await expect(dialog.getByText("Tạm tính")).toBeVisible();
  await expect(dialog.getByText("700.000 đ")).toBeVisible();
  await expect(dialog.getByText("Giảm giá")).toBeVisible();
  await expect(dialog.getByText("-50.000 đ")).toBeVisible();
  await expect(dialog.getByText("Tổng cộng")).toBeVisible();
  await expect(dialog.locator("dl > div").filter({ hasText: "Tổng cộng" }).getByText("650.000 đ")).toBeVisible();
  await expect(dialog.getByText("Còn nợ")).toBeVisible();
  await expect(dialog.getByText("Ghi chú kiểm thử")).toBeVisible();
  await expect(dialog.getByText("HD-SECRET-001")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await expect(dialog).toHaveCount(0);
});

test("Hóa đơn chi tiết không tràn ngang trên mobile 390px", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockBase(page, baseURL);
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({
      json: {
        items: [{
          id: "invoice-1", invoiceNumber: "HD-1", status: "Unpaid", totalAmount: 200000, outstandingAmount: 200000,
          issuedAt: "2026-12-18T09:00:00+07:00",
          lines: [{ description: "Nhổ răng khôn hàm dưới", quantity: 1, unitPrice: 200000, amount: 200000, toothNumber: "48" }],
        }],
        page: 1, pageSize: 20, totalCount: 1,
      },
    }));
  await page.goto("/portal/invoices");
  await page.getByRole("button", { name: "Xem chi tiết" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
