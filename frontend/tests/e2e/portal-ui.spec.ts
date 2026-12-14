import { expect, test, type Page } from "@playwright/test";

async function mockEmptyPortal(page: Page, baseURL: string | undefined) {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({
      json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" },
    }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({
      json: {
        fullName: "Bệnh nhân thử nghiệm",
        patientCode: "BN-001",
        clinicName: "Nha khoa Trung tâm",
        verificationStatus: "Verified",
      },
    }));
  await page.route("**/api/portal/medical-history", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/portal/odontogram", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
}

async function mockLinkedHome(page: Page, baseURL: string | undefined) {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({
      json: {
        fullName: "Bệnh nhân thử nghiệm",
        patientCode: null,
        clinicName: "Nha khoa Trung tâm",
        verificationStatus: "Pending",
      },
    }));
  const day = 86_400_000;
  const at = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({
      json: {
        items: [
          { id: "done", status: "Completed", doctorName: "BS cũ", startsAt: at(-1), reason: "Tái khám đã xong" },
          { id: "later", status: "Confirmed", doctorName: "BS sau", startsAt: at(7), reason: "Lịch hẹn sau" },
          { id: "next", status: "Pending", doctorName: "BS tiếp theo", startsAt: at(2), reason: "Khám tổng quát" },
        ],
        page: 1, pageSize: 20, totalCount: 3,
      },
    }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({
      json: {
        items: [{
          code: "TT-001", status: "Issued", issuedAt: at(-1),
          medicines: [{ name: "Paracetamol", unit: "viên", quantity: 10, dosage: "2 viên/ngày", instructions: null }],
        }],
        page: 1, pageSize: 20, totalCount: 1,
      },
    }));
  // Nợ nằm ở cả 2 trang: trang 1 có 100.000, trang 2 có 50.000 → tổng 150.000.
  await page.route("**/api/portal/invoices?*", (route) => {
    const pageNo = Number(new URL(route.request().url()).searchParams.get("page") ?? "1");
    const items = pageNo === 1
      ? [{ invoiceNumber: "HD-1", status: "Unpaid", totalAmount: 100_000, outstandingAmount: 100_000, issuedAt: at(-3) }]
      : [{ invoiceNumber: "HD-2", status: "PartiallyPaid", totalAmount: 200_000, outstandingAmount: 50_000, issuedAt: at(-2) }];
    return route.fulfill({ json: { items, page: pageNo, pageSize: 1, totalCount: 2 } });
  });
}

test("Sổ khám rỗng: hiện empty state, hết chữ đang tải, font Be Vietnam Pro", async ({ page, baseURL }) => {
  await mockEmptyPortal(page, baseURL);
  await page.goto("/portal/records");

  await expect(page.getByText("Bạn chưa có lịch hẹn tại phòng khám này.")).toBeVisible();
  await expect(page.getByText("Đang tải…")).toHaveCount(0);
  await expect.poll(async () =>
    page.evaluate(() => getComputedStyle(document.body).fontFamily),
  ).toContain("Be Vietnam Pro");
});

test("Trang chủ mobile: hồ sơ, lịch tiếp theo, toa mới nhất, thẻ nợ nhiều trang, bottom bar 4 mục", async ({ page, baseURL }) => {
  await mockLinkedHome(page, baseURL);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/portal/dashboard");

  await expect(page.getByRole("heading", { name: /Bệnh nhân thử nghiệm/ })).toBeVisible();
  await expect(page.getByText("Chưa cấp mã")).toBeVisible();
  await expect(page.getByText("Nha khoa Trung tâm").first()).toBeVisible();
  await expect(page.getByText(/Chưa xác minh/)).toBeVisible();

  await expect(page.getByText("Khám tổng quát")).toBeVisible();
  expect(await page.getByText("Lịch hẹn sau").count()).toBe(0);
  await expect(page.getByRole("link", { name: /Đặt lịch/ }).first()).toBeVisible();

  await expect(page.getByText("TT-001")).toBeVisible();
  await expect(page.getByText(/150\.000/)).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Điều hướng dưới" });
  await expect(nav).toBeVisible();
  for (const [label, href] of [
    ["Trang chủ", "/portal/dashboard"],
    ["Đặt lịch", "/portal/booking"],
    ["Sổ khám", "/portal/records"],
    ["Tài khoản", "/portal/profile"],
  ] as const) {
    await expect(nav.getByRole("link", { name: new RegExp(label) })).toHaveAttribute("href", href);
  }
  await expect(nav.getByRole("link", { name: /Trang chủ/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: /Đặt lịch/ }).first()).toBeVisible();
});

test("Chưa liên kết hồ sơ: onboarding hiện và nút gửi không bị bottom bar che", async ({ page, baseURL }) => {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: false, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) => route.fulfill({ status: 404, json: { detail: "Chưa có hồ sơ." } }));

  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto("/portal/dashboard");

  await expect(page.getByRole("heading", { name: "Chưa liên kết hồ sơ" })).toBeVisible();
  const submit = page.getByRole("button", { name: "Liên kết hồ sơ" });
  await expect(submit).toBeVisible();
  await submit.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

  const submitBox = await submit.boundingBox();
  const navBox = await page.getByRole("navigation", { name: "Điều hướng dưới" }).boundingBox();
  expect(submitBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  const overlap = submitBox!.y < navBox!.y + navBox!.height && submitBox!.y + submitBox!.height > navBox!.y
    && submitBox!.x < navBox!.x + navBox!.width && submitBox!.x + submitBox!.width > navBox!.x;
  expect(overlap).toBe(false);
});
