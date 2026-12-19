import { expect, test } from "@playwright/test";

test("Thêm và xem ảnh tại đúng dòng công việc sau khi tải lại", async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "auth_session", value: "1", url: baseURL! },
    { name: "auth_role", value: "superadmin", url: baseURL! },
  ]);
  const clinic = "11111111-1111-1111-1111-111111111111";
  const patient = "22222222-2222-2222-2222-222222222222";
  const row = { patientId: patient, patientName: "Bệnh nhân mẫu", patientCode: "TEST", date: "2026-12-19",
    doctorName: "Bác sĩ", currentTreatment: "Khám", nextTreatment: "" };
  const first = "33333333-3333-3333-3333-333333333333";
  const second = "44444444-4444-4444-4444-444444444444";
  const image = { id: "test-image", title: "Ảnh mẫu", contentType: "image/png", url: "/api/v1/patients/" + patient + "/images/test-image/content" };
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jp1sAAAAASUVORK5CYII=", "base64");
  const posts: string[] = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let json: unknown = [];
    if (path.endsWith("/auth/me")) json = { id: "staff", fullName: "Demo", activeClinicId: clinic, assignedClinicIds: [clinic], roles: ["SuperAdmin"], permissions: ["patients.read", "patients.update"] };
    if (path.endsWith("/auth/refresh-token")) json = { accessToken: "mock", expiresIn: 900 };
    if (path.endsWith("/notifications")) json = { data: { items: [], unreadCount: 0 } };
    if (path.endsWith("/patients/treatment-progress")) json = { items: [
      { ...row, id: first, images: [] }, { ...row, id: second, images: posts.length ? [image] : [] }
    ], totalCount: 2, page: 1, pageSize: 20 };
    if (request.method() === "POST" && !path.includes("/auth/")) {
      posts.push(path);
      expect(path).toBe("/api/v1/patients/" + patient + "/images");
      expect(request.postDataBuffer()?.toString()).toContain('name="treatmentProgressId"\r\n\r\n' + second);
      json = image;
    }
    if (path === image.url) return route.fulfill({ contentType: "image/png", body: png });
    return route.fulfill({ json });
  });
  await page.goto("/dental/treatment-plans");
  const rows = page.getByRole("row").filter({ hasText: row.patientName });
  await expect(rows).toHaveCount(2);
  await rows.nth(1).getByRole("button", { name: /Thêm hình ảnh/ }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Lưu hình ảnh" }).click();
  await expect(rows.nth(1).getByRole("button", { name: /Xem hình ảnh/ })).toBeVisible();
  await page.reload();
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByRole("button", { name: /Thêm hình ảnh/ })).toBeVisible();
  await rows.nth(1).getByRole("button", { name: /Xem hình ảnh/ }).click();
  await expect(page.getByRole("dialog").getByRole("img", { name: image.title })).toBeVisible();
  expect(posts).toHaveLength(1);
});
