import { test, expect, type Page } from "@playwright/test";

const clinicA = "11111111-1111-1111-1111-111111111111";
const clinicB = "22222222-2222-2222-2222-222222222222";
const doctorA = "33333333-3333-3333-3333-333333333333";
const doctorB = "44444444-4444-4444-4444-444444444444";
const slotDay = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const slotAt = `${slotDay}T10:00:00+07:00`;

function visit(id: string, clinicId: string, clinicName: string, doctorName: string, reason: string, offsetDays: number) {
  return {
    id,
    status: "Confirmed",
    doctorName,
    startsAt: new Date(Date.now() + offsetDays * 86_400_000).toISOString(),
    reason,
    clinicId,
    clinicName,
  };
}

async function setup(page: Page, baseURL: string | undefined) {
  await page.context().addCookies([{ name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }]);
  let joinedB = false;
  const requests: string[] = [];
  const posts: Array<{ doctorId?: string; startsAt?: string; reason?: string; clinicId?: string }> = [];
  let meCalls = 0;
  await page.route("**/api/portal/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    requests.push(`${request.method()} ${path}${url.search}`);
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path.endsWith("/account")) return json({ hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "Bệnh nhân đa chi nhánh" });
    if (path.endsWith("/me")) {
      meCalls++;
      return json({
        fullName: "Bệnh nhân đa chi nhánh",
        patientCode: "BN-009",
        clinicName: "Nha khoa Trung tâm",
        verificationStatus: "Verified",
        currentClinicId: clinicA,
        clinics: [
          { id: clinicA, name: "Nha khoa Trung tâm", joined: true },
          { id: clinicB, name: "Nha khoa Thủ Đức", joined: joinedB }
        ]
      });
    }
    if (path.endsWith("/doctors")) {
      if (url.searchParams.get("clinicId") === clinicB)
        return json([{ id: doctorB, name: "BS Thủ Đức", specialty: "Nha tổng quát" }]);
      if (url.searchParams.get("clinicId") === clinicA)
        return json([{ id: doctorA, name: "BS Trung Tâm", specialty: "Nha tổng quát" }]);
      return json([]);
    }
    if (path.endsWith("/availability")) {
      if (url.searchParams.get("clinicId") === clinicB && url.searchParams.get("doctorId") === doctorB)
        return json([{ startsAt: slotAt, endsAt: slotAt }]);
      return json([]);
    }
    if (path.endsWith(`/patient/clinics/${clinicB}`) && request.method() === "POST") {
      joinedB = true;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith("/appointments") && request.method() === "POST") {
      posts.push(request.postDataJSON());
      return route.fulfill({ status: 201, json: { id: "new-visit" } });
    }
    if (path.endsWith("/appointments")) {
      return json({
        items: [
          visit("a1", clinicA, "Nha khoa Trung tâm", "BS Trung Tâm", "Khám tổng quát tại trung tâm", 3),
          visit("b1", clinicB, "Nha khoa Thủ Đức", "BS Thủ Đức", "Tái khám tại Thủ Đức", 4)
        ],
        page: 1, pageSize: 20, totalCount: 2
      });
    }
    return json({});
  });
  return { requests, posts, getMeCalls: () => meCalls };
}

test("Đặt lịch đa chi nhánh: chọn chi nhánh, thêm hồ sơ mới, đặt lịch kèm clinicId và lọc lịch theo chi nhánh", async ({ page, baseURL }) => {
  const api = await setup(page, baseURL);
  await page.goto("/portal/booking");
  await expect(page.getByRole("heading", { level: 1, name: "Đặt lịch khám" })).toBeVisible();
  await expect(page.getByText("Chọn chi nhánh khám")).toBeVisible();

  // Dữ liệu mặc định: 2 chi nhánh, 1 đã có hồ sơ, 1 chưa; 2 lịch hẹn có badge chi nhánh.
  const branchPicker = page.locator("fieldset", { hasText: "Chọn chi nhánh khám" });
  await expect(branchPicker.getByText("Nha khoa Trung tâm")).toBeVisible();
  await expect(branchPicker.getByText("Nha khoa Thủ Đức")).toBeVisible();
  await expect(page.getByText("Khám tổng quát tại trung tâm")).toBeVisible();
  await expect(page.getByText("Tái khám tại Thủ Đức")).toBeVisible();

  const branchFilter = page.getByLabel("Lọc theo chi nhánh");
  await expect(branchFilter).toBeVisible();
  await branchFilter.selectOption(clinicA);
  await expect(page.getByText("Khám tổng quát tại trung tâm")).toBeVisible();
  await expect(page.getByText("Tái khám tại Thủ Đức")).toHaveCount(0);
  await branchFilter.selectOption("");

  // Chọn chi nhánh chưa có hồ sơ → bắt buộc thêm hồ sơ trước khi chọn bác sĩ.
  await branchPicker.getByText("Nha khoa Thủ Đức").click();
  await expect(page.getByText("Bạn chưa có hồ sơ tại Nha khoa Thủ Đức.")).toBeVisible();
  await expect(page.getByLabel(/Bác sĩ/)).toHaveCount(0);
  await page.getByRole("button", { name: "Thêm hồ sơ tại chi nhánh này" }).click();
  await expect.poll(() => api.requests.some((r) => r.startsWith(`POST /api/portal/patient/clinics/${clinicB}`))).toBe(true);

  // Sau khi thêm hồ sơ, bác sĩ được tải theo clinicId=clinicB.
  await expect.poll(() => api.requests.some((r) => r.includes(`/api/portal/doctors?clinicId=${clinicB}`))).toBe(true);
  await page.getByLabel(/Bác sĩ/).selectOption(doctorB);
  await page.getByLabel(/Ngày khám/).fill(slotDay);
  await page.getByText("10:00", { exact: true }).click();
  await expect(page.getByRole("radio", { name: "10:00" })).toBeChecked();
  await expect.poll(() => api.requests.some((r) => r.includes(`/api/portal/availability?`) && r.includes(`clinicId=${clinicB}`))).toBe(true);

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: /Xem lại/ })).toBeVisible();
  await expect(page.locator("main dl").getByText("Nha khoa Thủ Đức")).toBeVisible();
  await expect(page.locator("main dl").getByText(/BS Thủ Đức/)).toBeVisible();
  await page.getByRole("button", { name: "Gửi yêu cầu đặt lịch" }).click();
  await expect(page.getByText(/Đã gửi yêu cầu đặt lịch/)).toBeVisible();
  expect(api.posts).toEqual([{ doctorId: doctorB, startsAt: slotAt, reason: "", clinicId: clinicB }]);
});

test("Đặt lịch một chi nhánh: không gửi clinicId để tương thích API cũ", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }]);
  const posts: Array<Record<string, unknown>> = [];
  await page.route("**/api/portal/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/\/$/, "");
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path.endsWith("/account")) return json({ hasLinkedRecord: true, profileRequired: false, profiles: [], fullName: "BN" });
    if (path.endsWith("/me")) return json({ fullName: "BN", patientCode: null, clinicName: "Nha khoa Trung tâm", verificationStatus: "Verified" });
    if (path.endsWith("/doctors")) return json([{ id: doctorA, name: "BS A", specialty: null }]);
    if (path.endsWith("/availability")) return json([{ startsAt: slotAt, endsAt: slotAt }]);
    if (path.endsWith("/appointments") && request.method() === "POST") { posts.push(request.postDataJSON()); return route.fulfill({ status: 201, json: {} }); }
    if (path.endsWith("/appointments")) return json({ items: [], page: 1, pageSize: 20, totalCount: 0 });
    return json({});
  });
  await page.goto("/portal/booking");
  await expect(page.getByText("Chọn chi nhánh khám")).toHaveCount(0);
  await page.getByLabel(/Bác sĩ/).selectOption(doctorA);
  await page.getByLabel(/Ngày khám/).fill(slotDay);
  await page.getByText("10:00", { exact: true }).click();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await page.getByRole("button", { name: "Gửi yêu cầu đặt lịch" }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ doctorId: doctorA, startsAt: slotAt, reason: "" });
});
