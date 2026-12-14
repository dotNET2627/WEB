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

test("Sổ khám rỗng: hiện empty state, hết chữ đang tải, font Be Vietnam Pro", async ({ page, baseURL }) => {
  await mockEmptyPortal(page, baseURL);
  await page.goto("/portal/records");

  await expect(page.getByText("Bạn chưa có lịch hẹn tại phòng khám này.")).toBeVisible();
  await expect(page.getByText("Đang tải…")).toHaveCount(0);
  await expect.poll(async () =>
    page.evaluate(() => getComputedStyle(document.body).fontFamily),
  ).toContain("Be Vietnam Pro");
});
