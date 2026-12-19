import AxeBuilder from "@axe-core/playwright";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { AddressInfo } from "node:net";
import path from "node:path";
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

test("Trang chủ mobile: hồ sơ, lịch tiếp theo, toa mới nhất, thẻ nợ nhiều trang", async ({ page, baseURL }) => {
  await mockLinkedHome(page, baseURL);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/portal/dashboard");

  await expect(page.getByRole("heading", { name: /Bệnh nhân thử nghiệm/ })).toBeVisible();
  await expect(page.getByText("Nha khoa Trung tâm").first()).toBeVisible();
  await expect(page.getByText(/Chưa xác minh/)).toBeVisible();

  await expect(page.getByText("Khám tổng quát")).toBeVisible();
  expect(await page.getByText("Lịch hẹn sau").count()).toBe(0);
  await expect(page.getByRole("link", { name: /Đặt lịch/ }).first()).toBeVisible();

  await expect(page.getByText("Paracetamol", { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/150\.000/).first()).toBeVisible();
  await expect(page.getByText("TT-001", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/BN-001/)).toHaveCount(0);
});

test("Portal desktop 1440px: sidebar trái đủ 6 mục, không có nút mở danh mục", async ({ page, baseURL }) => {
  await mockLinkedHome(page, baseURL);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/portal/dashboard");

  const nav = page.getByRole("navigation", { name: "Danh mục" });
  await expect(nav).toBeVisible();
  for (const href of [
    "/portal/dashboard",
    "/portal/records",
    "/portal/booking",
    "/portal/invoices",
    "/portal/prescriptions",
    "/portal/profile",
  ]) {
    await expect(nav.locator(`a[href="${href}"]`)).toBeVisible();
  }
  await expect(nav.locator('a[href="/portal/dashboard"]')).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Mở danh mục" })).toHaveCount(0);
});

test("Portal mobile 390px: hamburger mở drawer, đủ 6 mục, Escape đóng, bấm link đóng", async ({ page, baseURL }) => {
  await mockLinkedHome(page, baseURL);
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/portal/dashboard");

  const openButton = page.getByRole("button", { name: "Mở danh mục" });
  await expect(openButton).toBeVisible();
  await openButton.click();

  const drawer = page.getByRole("complementary", { name: "Danh mục" }).last();
  await expect(drawer).toBeVisible();
  for (const href of [
    "/portal/dashboard",
    "/portal/records",
    "/portal/booking",
    "/portal/invoices",
    "/portal/prescriptions",
    "/portal/profile",
  ]) {
    await expect(drawer.locator(`a[href="${href}"]`)).toBeVisible();
  }
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Đóng danh mục");

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0); // aside desktop display:none nên không có complementary nào
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Mở danh mục");

  await openButton.click();
  await drawer.locator('a[href="/portal/invoices"]').click();
  await expect(page).toHaveURL(/\/portal\/invoices$/);
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Mở danh mục");
});

test("Portal home: thông báo ưu tiên đúng và hướng dẫn 3 bước", async ({ page, baseURL }) => {
  await mockLinkedHome(page, baseURL);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/portal/dashboard");

  const alerts = page.locator("section", { has: page.getByRole("heading", { name: "Thông báo" }) });
  await expect(alerts).toBeVisible();
  await expect(alerts.getByText(/Còn 150\.000 đ chưa thanh toán/)).toBeVisible();
  await expect(alerts.getByText(/Lịch hẹn/)).toBeVisible();
  await expect(alerts.getByText(/Toa thuốc mới đã được phát hành/)).toBeVisible();
  await expect(alerts.locator('a[href="/portal/invoices"]')).toBeVisible();
  await expect(alerts.locator('a[href="/portal/records"]')).toBeVisible();
  await expect(alerts.locator('a[href="/portal/prescriptions"]')).toBeVisible();
  await expect(alerts.getByText(/TT-001/)).toHaveCount(0);

  const order = await page.locator("main").innerText();
  expect(order.indexOf("Còn 150.000 đ")).toBeLessThan(order.indexOf("Lịch hẹn"));
  expect(order.indexOf("Lịch hẹn")).toBeLessThan(order.indexOf("Toa thuốc mới"));

  const guide = page.locator("section", { has: page.getByRole("heading", { name: "Bắt đầu nhanh" }) });
  await expect(guide).toBeVisible();
  await expect(guide.locator("ol > li")).toHaveCount(3);
  await expect(guide.locator('a[href="/portal/booking"]')).toBeVisible();
  await expect(guide.getByText("Đến khám đúng giờ")).toBeVisible();
  await expect(guide.locator('a[href="/portal/invoices"]')).toBeVisible();
});

test("Portal home: ẩn thông báo khi không có việc, toa thiếu issuedAt không lỗi", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({ json: { fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" } }));
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({ json: { items: [{ code: "TT-NULL", status: "Issued", issuedAt: null, medicines: [] }], page: 1, pageSize: 20, totalCount: 1 } }));
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));

  await page.goto("/portal/dashboard");
  await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Thông báo" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Bắt đầu nhanh" })).toBeVisible();
});

test("Portal: footer thật trên trang chủ và trang hóa đơn", async ({ page, baseURL }) => {
  await mockLinkedHome(page, baseURL);
  await page.goto("/portal/dashboard");

  const footer = page.getByRole("contentinfo");
  await expect(footer).toBeVisible();
  await expect(footer.getByText("Dental Care").first()).toBeVisible();
  for (const href of ["/portal/booking", "/portal/records", "/portal/invoices", "/portal/prescriptions"]) {
    await expect(footer.locator(`a[href="${href}"]`)).toBeVisible();
  }
  await expect(footer.getByText(/Cần hỗ trợ\? Liên hệ phòng khám/)).toBeVisible();
  await expect(footer.getByText(/© \d{4}/)).toBeVisible();

  await page.goto("/portal/invoices");
  await expect(page.getByRole("contentinfo")).toBeVisible();
});

test("Chưa liên kết hồ sơ: onboarding hiện và nút gửi không bị che", async ({ page, baseURL }) => {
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
  expect(submitBox).not.toBeNull();
  // Không còn bottom bar: nút gửi phải nằm trong viewport sau khi cuộn xuống cuối.
  expect(submitBox!.y + submitBox!.height).toBeLessThanOrEqual(500 + 1);
});

async function mockBookingBase(page: Page, baseURL: string | undefined) {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({ json: { fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" } }));
}

const atVN = (offsetDays: number, hour: number) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, "0")}:00:00+07:00`;
};

test("Lịch đã đặt: tải đủ trang rồi lọc tab Sắp tới/Đã qua", async ({ page, baseURL }) => {
  await mockBookingBase(page, baseURL);
  await page.route("**/api/portal/doctors", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/portal/appointments?*", (route) => {
    const pageNo = Number(new URL(route.request().url()).searchParams.get("page") ?? "1");
    const items = pageNo === 1
      ? [{ id: "done", status: "Completed", doctorName: "BS cũ", startsAt: atVN(-1, 9), reason: "Lịch đã hoàn thành trang một" }]
      : [{ id: "next", status: "Confirmed", doctorName: "BS sau", startsAt: atVN(3, 9), reason: "Lịch sắp tới trang hai" }];
    return route.fulfill({ json: { items, page: pageNo, pageSize: 1, totalCount: 2 } });
  });
  await page.goto("/portal/booking");

  await expect(page.getByText("Lịch sắp tới trang hai")).toBeVisible();
  expect(await page.getByText("Lịch đã hoàn thành trang một").count()).toBe(0);

  await expect(page.getByRole("button", { name: "Sắp tới" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Đã qua" }).click();
  await expect(page.getByRole("button", { name: "Đã qua" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Lịch đã hoàn thành trang một")).toBeVisible();
  expect(await page.getByText("Lịch sắp tới trang hai").count()).toBe(0);
});

test("Đặt lịch wizard 2 bước: bước 1 chưa gửi, bước 2 xem lại rồi gửi đúng 1 POST", async ({ page, baseURL }) => {
  await mockBookingBase(page, baseURL);
  await page.route("**/api/portal/doctors", (route) =>
    route.fulfill({ json: [{ id: "d1", name: "BS Nguyễn An", specialty: "Nha tổng quát" }] }));
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));

  const slotDay = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const slotAt = `${slotDay}T14:00:00+07:00`;
  await page.route("**/api/portal/availability?*", (route) =>
    route.fulfill({ json: [{ startsAt: slotAt, endsAt: slotAt }] }));

  const posts: Array<{ doctorId?: string; startsAt?: string; reason?: string }> = [];
  await page.route("**/api/portal/appointments", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts.push(route.request().postDataJSON());
    return route.fulfill({ json: {} });
  });

  await page.goto("/portal/booking");
  await page.getByLabel(/Bác sĩ/).selectOption("d1");
  await page.getByLabel(/Ngày khám/).fill(slotDay);
  await page.getByText("14:00", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "14:00" })).toBeChecked();

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: /Xem lại/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent ?? "")).toContain("Xem lại yêu cầu đặt lịch");
  await expect(page.getByText(/BS Nguyễn An/).first()).toBeVisible();
  expect(posts).toHaveLength(0);

  await page.getByRole("button", { name: "Quay lại" }).click();
  await expect(page.getByLabel(/Ngày khám/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent ?? "")).toContain("Đặt lịch khám");
  expect(posts).toHaveLength(0);

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await page.getByLabel(/Lý do khám/).fill("Đau răng hàm dưới");
  await page.getByRole("button", { name: "Gửi yêu cầu đặt lịch" }).click();

  await expect(page.getByText(/Đã gửi yêu cầu đặt lịch/)).toBeVisible();
  expect(posts).toEqual([{ doctorId: "d1", startsAt: slotAt, reason: "Đau răng hàm dưới" }]);
});

test("Sổ khám: bệnh sử, sơ đồ răng đã map tiếng Việt, trạng thái lạ không lộ mã, ẩn phân trang khi 1 trang", async ({ page, baseURL }) => {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({
      json: { fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" },
    }));
  await page.route("**/api/portal/medical-history", (route) =>
    route.fulfill({
      json: [{ type: "Mạn tính", name: "Tiểu đường tuýp 2", severity: "Nhẹ", note: "Đang dùng metformin", updatedAt: "2026-12-01T09:00:00+07:00" }],
    }));
  await page.route("**/api/portal/odontogram", (route) =>
    route.fulfill({
      json: [
        { toothNumber: 11, condition: "Caries", surfaces: ["O", "M"], note: "Cần trám" },
        { toothNumber: 46, condition: "Implant", surfaces: [], note: "Trụ Implant Straumann" },
        { toothNumber: 14, condition: "Bridge", surfaces: ["O"], note: "Cầu răng sứ 3 đơn vị" },
      ],
    }));
  const day = 86_400_000;
  const at = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();
  // API trả cũ trước, mới sau — UI phải sắp giảm dần theo giờ hẹn.
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({
      json: {
        items: [
          { id: "old", status: "Completed", doctorName: "BS cũ", startsAt: at(-5), reason: "Tái khám cũ" },
          { id: "new", status: "SomeNewStatus", doctorName: "BS mới", startsAt: at(-1), reason: "Tái khám mới" },
        ],
        page: 1, pageSize: 20, totalCount: 2,
      },
    }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({
      json: {
        items: [{
          code: "TT-OLD", status: "Issued", issuedAt: at(-4),
          medicines: [{ name: "Thuốc cũ", unit: "viên", quantity: 5, dosage: "", instructions: null }],
        }, {
          code: "TT-NEW", status: "Dispensed", issuedAt: at(-1),
          medicines: [{ name: "Thuốc mới", unit: "viên", quantity: 10, dosage: "2 viên/ngày", instructions: "Uống sau ăn" }],
        }],
        page: 1, pageSize: 20, totalCount: 2,
      },
    }));
  await page.goto("/portal/records");

  await expect(page.getByText("Tiểu đường tuýp 2")).toBeVisible();
  await expect(page.getByText("Răng 11 · Sâu răng")).toBeVisible();
  await expect(page.getByText("Mặt răng: mặt nhai, mặt gần")).toBeVisible();
  await expect(page.getByText("Răng 46 · Cấy ghép Implant")).toBeVisible();
  await expect(page.getByText("Răng 14 · Cầu răng")).toBeVisible();
  await expect(page.getByText("Đang cập nhật").first()).toBeVisible();
  for (const raw of ["SomeNewStatus", "Caries", "TT-OLD", "TT-NEW", "BN-001"]) {
    await expect(page.getByText(raw, { exact: true })).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: "Trang trước" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Trang sau" })).toHaveCount(0);
  // Toa cũ không có dosage rỗng thì không render <p> rỗng — kiểm qua thẻ thuốc mới vẫn hiện.
  await expect(page.getByText(/Thuốc mới/)).toBeVisible();

  const order = await page.evaluate(() => {
    const text = document.body.innerText;
    return {
      newVisit: text.indexOf("Tái khám mới"),
      oldVisit: text.indexOf("Tái khám cũ"),
      newRx: text.indexOf("Thuốc mới"),
      oldRx: text.indexOf("Thuốc cũ"),
    };
  });
  expect(order.newVisit).toBeGreaterThan(-1);
  expect(order.newVisit).toBeLessThan(order.oldVisit);
  expect(order.newRx).toBeLessThan(order.oldRx);
});

test("Toa thuốc 360px: dạng thẻ, không bảng cuộn ngang", async ({ page, baseURL }) => {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({ json: { fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" } }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({
      json: {
        items: [{
          code: "TT-360", status: "Issued", issuedAt: new Date().toISOString(),
          medicines: [{ name: "Paracetamol", unit: "viên", quantity: 10, dosage: "2 viên/ngày", instructions: null }],
        }],
        page: 1, pageSize: 20, totalCount: 1,
      },
    }));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/portal/prescriptions");

  await expect(page.getByText("Paracetamol", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("TT-360")).toHaveCount(0);
  await expect(page.locator("table")).toHaveCount(0);
  const noHScroll = await page.evaluate(() => {
    const el = document.querySelector("main") ?? document.body;
    return el.scrollWidth <= el.clientWidth;
  });
  expect(noHScroll).toBe(true);
  await expect(page.getByRole("button", { name: "Trang trước" })).toHaveCount(0);
});

test("Hoá đơn: nhãn trạng thái tiếng Việt, không lộ mã hóa đơn hay mã trạng thái", async ({ page, baseURL }) => {
  await mockBookingBase(page, baseURL);
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({
      json: {
        items: [
          { invoiceNumber: "HD-TEST-1", status: "Unpaid", totalAmount: 100_000, outstandingAmount: 100_000, issuedAt: "2026-12-01T09:00:00+07:00" },
          { invoiceNumber: "HD-TEST-2", status: "Paid", totalAmount: 200_000, outstandingAmount: 0, issuedAt: "2026-12-02T09:00:00+07:00" },
          { invoiceNumber: "HD-TEST-3", status: "MysteryStatus", totalAmount: 300_000, outstandingAmount: 150_000, issuedAt: "2026-12-03T09:00:00+07:00" },
        ],
        page: 1, pageSize: 20, totalCount: 3,
      },
    }));
  await page.goto("/portal/invoices");

  await expect(page.getByText("Chưa thanh toán")).toBeVisible();
  await expect(page.getByText("Đã thanh toán")).toBeVisible();
  await expect(page.getByText("Đang cập nhật").first()).toBeVisible();
  await expect(page.getByText("100.000 đ", { exact: true })).toBeVisible();
  await expect(page.getByText(/Còn nợ: 150\.000 đ/)).toBeVisible();
  for (const raw of ["Unpaid", "PartiallyPaid", "Paid", "Cancelled", "MysteryStatus", "HD-TEST-1", "HD-TEST-2", "HD-TEST-3"]) {
    await expect(page.getByText(raw, { exact: true })).toHaveCount(0);
  }
});

test("Tài khoản: 2 hồ sơ, bấm Chuyển gửi POST select đúng id rồi về dashboard", async ({ page, baseURL }) => {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Nguyễn Văn An" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({
      json: { fullName: "Nguyễn Văn An", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" },
    }));
  const firstId = "11111111-1111-1111-1111-111111111111";
  const secondId = "22222222-2222-2222-2222-222222222222";
  await page.route("**/api/portal/profiles", (route) =>
    route.fulfill({
      json: {
        activePatientId: firstId,
        profiles: [
          { patientId: firstId, clinicId: "c1", fullName: "Nguyễn Văn An", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", relationship: "Self", verifiedAt: "2026-01-01T00:00:00Z", lastUsedAt: null },
          { patientId: secondId, clinicId: "c2", fullName: "Trần Thị Bình", patientCode: null, clinicName: "Nha khoa DentalCare - Chi nhánh 2", relationship: "Child", verifiedAt: null, lastUsedAt: null },
        ],
      },
    }));
  const selects: string[] = [];
  await page.route("**/api/portal/profiles/*/select", async (route) => {
    selects.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({
      json: { patientId: secondId, clinicId: "c2", fullName: "Trần Thị Bình", patientCode: null, clinicName: "Nha khoa DentalCare - Chi nhánh 2", relationship: "Child", verifiedAt: null, lastUsedAt: null },
    });
  });
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 1, totalCount: 0 } }));

  await page.goto("/portal/profile");

  await expect(page.getByText("Nguyễn Văn An").first()).toBeVisible();
  await expect(page.getByText("Trần Thị Bình")).toBeVisible();
  await expect(page.getByText("Đang dùng")).toBeVisible();
  await expect(page.getByRole("link", { name: /Liên kết thêm hồ sơ bằng mã/ })).toHaveAttribute("href", "/portal/account?addProfile=1");
  await expect(page.getByRole("button", { name: "Đăng xuất" }).last()).toBeVisible();

  await page.getByRole("button", { name: /Chuyển.*Trần Thị Bình/ }).click();

  await expect(page).toHaveURL(/\/portal\/dashboard$/);
  expect(selects).toEqual([`POST /api/portal/profiles/${secondId}/select`]);
});

test("Dashboard profileRequired: hiện link chọn hồ sơ thay vì retry vô ích", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }]);
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: true, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) => route.fulfill({ status: 409, json: { detail: "profile_required" } }));
  await page.goto("/portal/dashboard");
  await expect(page.getByRole("heading", { name: /Chọn hồ sơ/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Chọn hồ sơ/ })).toHaveAttribute("href", "/portal/profile");
  await expect(page.getByRole("button", { name: "Thử lại" })).toHaveCount(0);
});

test("Thẻ nợ chỉ PartiallyPaid: nhãn Thanh toán một phần, không ghi Chưa thanh toán", async ({ page, baseURL }) => {
  await mockBookingBase(page, baseURL);
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({ json: { items: [], page: 1, pageSize: 20, totalCount: 0 } }));
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({ json: { items: [{ invoiceNumber: "HD-P", status: "PartiallyPaid", totalAmount: 200_000, outstandingAmount: 50_000, issuedAt: "2026-12-02T09:00:00+07:00" }], page: 1, pageSize: 20, totalCount: 1 } }));
  await page.goto("/portal/dashboard");
  await expect(page.getByText("Thanh toán một phần")).toBeVisible();
  await expect(page.getByText("Chưa thanh toán", { exact: true })).toHaveCount(0);
});

test("Proxy thật (Next+stub backend): select set portal_profile, forward X-Patient-Id, 401 xoá cookie, account ?addProfile=1 không redirect", async () => {
  test.setTimeout(240_000);
  const frontendDir = path.resolve(__dirname, "../..");
  const patientId = "22222222-2222-2222-2222-222222222222";
  const seen: Array<{ method: string; path: string; patientIdHeader: string | undefined }> = [];
  const stub: Server = createServer((req, res) => {
    seen.push({ method: req.method ?? "", path: req.url ?? "", patientIdHeader: req.headers["x-patient-id"] as string | undefined });
    const json = (status: number, body: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    const expired = (req.headers.authorization ?? "").includes("b".repeat(64));
    if (req.method === "POST" && /^\/api\/v1\/portal\/profiles\/[^/]+\/select$/.test(req.url ?? "")) return json(200, { patientId });
    if (req.url?.startsWith("/api/v1/portal/auth/account")) return expired ? json(401, { detail: "expired" }) : json(200, { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" });
    if (req.url?.startsWith("/api/v1/portal/me")) return expired ? json(401, { detail: "expired" }) : json(200, { fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" });
    return json(404, {});
  });
  await new Promise<void>((r) => stub.listen(0, "127.0.0.1", r));
  const stubPort = (stub.address() as AddressInfo).port;
  const probe = createServer();
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
  const nextPort = (probe.address() as AddressInfo).port;
  await new Promise<void>((r) => probe.close(() => r()));
  const origin = `http://127.0.0.1:${nextPort}`;
  mkdirSync(path.join(frontendDir, ".next-dev"), { recursive: true });
  writeFileSync(path.join(frontendDir, ".next-dev", `tsconfig.dev-${nextPort}.json`), JSON.stringify({
    extends: "../tsconfig.json", compilerOptions: { baseUrl: ".." }, exclude: ["../node_modules"],
    include: ["../next-env.d.ts", "../src/**/*.ts", "../src/**/*.tsx", `./dev-${nextPort}/types/**/*.ts`, `./dev-${nextPort}/dev/types/**/*.ts`],
  }, null, 2));
  const nextBin = path.join(frontendDir, "node_modules", "next", "dist", "bin", "next");
  const child: ChildProcess = spawn(process.execPath, [nextBin, "dev", "--port", String(nextPort)], {
    cwd: frontendDir, stdio: "ignore",
    env: { ...process.env, PORTAL_API_BASE_URL: `http://127.0.0.1:${stubPort}`, PORTAL_ORIGIN: origin, DENTAL_DEV_PORT: String(nextPort), NEXT_TELEMETRY_DISABLED: "1" },
  });
  const cookiesOf = (res: Response) => ((res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""]).join("\n");
  const session = `dental_patient_session=${"a".repeat(64)}`;
  try {
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      try { const r = await fetch(`${origin}/portal/login`, { redirect: "manual" }); ready = r.status < 500; } catch { /* chưa lên */ }
      if (!ready) await new Promise((r) => setTimeout(r, 1000));
    }
    expect(ready, "spawned Next dev server không lên").toBe(true);

    // (a) POST select qua proxy thật → Set-Cookie portal_profile.
    const selectRes = await fetch(`${origin}/api/portal/profiles/${patientId}/select`, { method: "POST", headers: { Origin: origin, Cookie: session } });
    expect(selectRes.status).toBe(200);
    expect(cookiesOf(selectRes)).toContain(`portal_profile=${patientId}`);

    // (b) GET resource sau đó forward X-Patient-Id tới stub backend.
    const meRes = await fetch(`${origin}/api/portal/me`, { headers: { Cookie: `${session}; portal_profile=${patientId}` } });
    expect(meRes.status).toBe(200);
    expect(seen.some((s) => s.path.startsWith("/api/v1/portal/me") && s.patientIdHeader === patientId)).toBe(true);

    // (c) Backend 401 ở [resource] → xoá cả session lẫn portal_profile.
    const expiredRes = await fetch(`${origin}/api/portal/me`, { headers: { Cookie: `dental_patient_session=${"b".repeat(64)}; portal_profile=${patientId}` } });
    expect(expiredRes.status).toBe(401);
    const cleared = cookiesOf(expiredRes);
    expect(cleared).toContain("portal_profile=;");
    expect(cleared).toContain("dental_patient_session=;");

    // (d) account: linked + không flag → redirect; linked + ?addProfile=1 → form, không redirect.
    const noFlag = await fetch(`${origin}/portal/account`, { headers: { Cookie: session }, redirect: "manual" });
    expect([307, 308]).toContain(noFlag.status);
    expect(noFlag.headers.get("location") ?? "").toContain("/portal/dashboard");
    const flagged = await fetch(`${origin}/portal/account?addProfile=1`, { headers: { Cookie: session }, redirect: "manual" });
    expect(flagged.status).toBe(200);
    expect(await flagged.text()).toContain("Mã kích hoạt");
  } finally {
    child.kill();
    await new Promise<void>((r) => stub.close(() => r()));
  }
});

// --- Task 7: ma trận responsive + axe toàn portal ---

const MATRIX_WIDTHS = [360, 390, 768, 1440] as const;

const MATRIX_PAGES = [
  { slug: "home", path: "/portal/dashboard", heading: /Xin chào/ },
  { slug: "booking", path: "/portal/booking", heading: /Đặt lịch khám/ },
  { slug: "records", path: "/portal/records", heading: /Sổ khám/ },
  { slug: "prescriptions", path: "/portal/prescriptions", heading: /Toa thuốc của tôi/ },
  { slug: "invoices", path: "/portal/invoices", heading: /Hóa đơn của tôi/ },
  { slug: "profile", path: "/portal/profile", heading: /^Tài khoản$/ },
] as const;

async function mockRichPortal(page: Page, baseURL: string | undefined) {
  await page.context().addCookies([
    { name: "dental_patient_session", value: "a".repeat(64), url: baseURL! },
  ]);
  const firstId = "11111111-1111-1111-1111-111111111111";
  const secondId = "22222222-2222-2222-2222-222222222222";
  await page.route("**/api/portal/account", (route) =>
    route.fulfill({ json: { hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" } }));
  await page.route("**/api/portal/me", (route) =>
    route.fulfill({
      json: { fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" },
    }));
  await page.route("**/api/portal/medical-history", (route) =>
    route.fulfill({
      json: [{ type: "Mạn tính", name: "Tiểu đường tuýp 2", severity: "Nhẹ", note: "Đang dùng metformin", updatedAt: "2026-12-01T09:00:00+07:00" }],
    }));
  await page.route("**/api/portal/odontogram", (route) =>
    route.fulfill({
      json: [
        { toothNumber: 11, condition: "Caries", surfaces: ["O", "M"], note: "Cần trám" },
        { toothNumber: 46, condition: "Implant", surfaces: [], note: "Trụ Implant Straumann" },
        { toothNumber: 14, condition: "Bridge", surfaces: ["O"], note: "Cầu răng sứ 3 đơn vị" },
      ],
    }));
  const day = 86_400_000;
  const at = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();
  await page.route("**/api/portal/appointments?*", (route) =>
    route.fulfill({
      json: {
        items: [
          { id: "next", status: "Pending", doctorName: "BS Nguyễn An", startsAt: at(2), reason: "Khám tổng quát" },
          { id: "done", status: "Completed", doctorName: "BS cũ", startsAt: at(-1), reason: "Tái khám đã xong" },
        ],
        page: 1, pageSize: 20, totalCount: 2,
      },
    }));
  await page.route("**/api/portal/prescriptions?*", (route) =>
    route.fulfill({
      json: {
        items: [{
          code: "TT-001", status: "Issued", issuedAt: at(-1),
          medicines: [{ name: "Paracetamol", unit: "viên", quantity: 10, dosage: "2 viên/ngày", instructions: "Uống sau ăn" }],
        }],
        page: 1, pageSize: 20, totalCount: 1,
      },
    }));
  await page.route("**/api/portal/invoices?*", (route) =>
    route.fulfill({
      json: {
        items: [
          { invoiceNumber: "HD-1", status: "Unpaid", totalAmount: 100_000, outstandingAmount: 100_000, issuedAt: at(-3) },
          { invoiceNumber: "HD-2", status: "Paid", totalAmount: 200_000, outstandingAmount: 0, issuedAt: at(-2) },
        ],
        page: 1, pageSize: 20, totalCount: 2,
      },
    }));
  await page.route("**/api/portal/doctors", (route) =>
    route.fulfill({ json: [{ id: "d1", name: "BS Nguyễn An", specialty: "Nha tổng quát" }] }));
  await page.route("**/api/portal/profiles", (route) =>
    route.fulfill({
      json: {
        activePatientId: firstId,
        profiles: [
          { patientId: firstId, clinicId: "c1", fullName: "Bệnh nhân thử nghiệm", patientCode: "BN-001", clinicName: "Nha khoa Trung tâm", relationship: "Self", verifiedAt: "2026-01-01T00:00:00Z", lastUsedAt: null },
          { patientId: secondId, clinicId: "c2", fullName: "Trần Thị Bình", patientCode: null, clinicName: "Nha khoa DentalCare - Chi nhánh 2", relationship: "Child", verifiedAt: null, lastUsedAt: null },
        ],
      },
    }));
}

function shotDir(): string | undefined {
  const dir = process.env.PORTAL_SCREENSHOT_DIR;
  if (dir) mkdirSync(dir, { recursive: true });
  return dir;
}

for (const width of MATRIX_WIDTHS) {
  for (const p of MATRIX_PAGES) {
    test(`ma trận ${p.slug} ${width}px: không tràn ngang`, async ({ page, baseURL }) => {
      await mockRichPortal(page, baseURL);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(p.path);
      await expect(page.getByRole("heading", { name: p.heading }).first()).toBeVisible();
      await expect.poll(() => page.getByText("Đang tải…").count()).toBe(0);
      const dir = shotDir();
      if (dir) await page.screenshot({ path: `${dir}/${p.slug}-${width}.png`, fullPage: true });
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth, `${p.slug}@${width} scrollWidth=${overflow.scrollWidth}`).toBeLessThanOrEqual(overflow.innerWidth + 1);
    });
  }
}

for (const p of MATRIX_PAGES) {
  test(`ma trận ${p.slug} 360px: cuộn tới cuối, phần tử cuối trong main không bị che`, async ({ page, baseURL }) => {
    await mockRichPortal(page, baseURL);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(p.path);
    await expect(page.getByRole("heading", { name: p.heading }).first()).toBeVisible();
    await expect.poll(() => page.getByText("Đang tải…").count()).toBe(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

    // Bottom bar đã bỏ: nội dung cuối trong main phải nằm trọn trong viewport.
    const last = await page.evaluate(() => {
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.height > 0 && r.width > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const candidates = [...document.querySelectorAll("main *")].filter(
        (el) => visible(el) && el.children.length === 0 && (el.textContent ?? "").trim().length > 0,
      );
      const target = candidates.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0] as HTMLElement | undefined;
      if (!target) return null;
      const tr = target.getBoundingClientRect();
      return {
        covered: tr.bottom > window.innerHeight + 1 || tr.top < 0,
        tag: `${target.tagName.toLowerCase()}:"${(target.textContent ?? "").trim().slice(0, 40)}"`,
        bottom: tr.bottom,
        innerHeight: window.innerHeight,
      };
    });
    expect(last, `${p.slug}: không tìm thấy phần tử cuối trong main`).not.toBeNull();
    expect(last!.covered, `${p.slug}: ${last!.tag} bottom=${last!.bottom} vượt viewport=${last!.innerHeight}`).toBe(false);
  });
}

for (const width of [390, 1440] as const) {
  for (const p of MATRIX_PAGES) {
    test(`axe ${p.slug} ${width}px: không có violation serious/critical`, async ({ page, baseURL }) => {
      await mockRichPortal(page, baseURL);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(p.path);
      await expect(page.getByRole("heading", { name: p.heading }).first()).toBeVisible();
      await expect.poll(() => page.getByText("Đang tải…").count()).toBe(0);
      const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const serious = scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(
        serious.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s)`),
        `${p.slug}@${width} serious/critical violations`,
      ).toEqual([]);
    });
  }
}
