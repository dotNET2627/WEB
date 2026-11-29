import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const TARGET_URL = "http://localhost:3000/portal/login";

test.describe("Cổng đăng nhập Bệnh nhân (/portal/login) - Tiêu chuẩn Bảo mật & UI/UX", () => {

  test("1. Kiểm tra an ninh: Không để lộ demo, bypass OTP, hay liên kết nội bộ staff/admin", async ({ page }) => {
    await page.goto(TARGET_URL);
    await page.waitForLoadState("networkidle");

    const content = await page.content();

    // 1. Không có số điện thoại demo hoặc nút điền nhanh
    expect(content).not.toContain("SĐT mẫu");
    expect(content).not.toContain("0912345678");
    expect(content).not.toContain("123456");
    expect(content).not.toContain("Điền nhanh mã");

    // 2. Không có liên kết tới cổng nội bộ
    expect(await page.locator('a[href="/login"]').count()).toBe(0);
    expect(await page.locator('a[href="/admin/login"]').count()).toBe(0);
    expect(content).not.toContain("Cổng Bác sĩ");
    expect(content).not.toContain("SuperAdmin");
  });

  test("2. Kiểm tra tính chân thực: Không bịa số liệu, review giả, bác sĩ giả, huy hiệu HIPAA/SSL", async ({ page }) => {
    await page.goto(TARGET_URL);

    const content = await page.content();

    // 1. Không chứa số liệu giả mạo
    expect(content).not.toContain("48,200+");
    expect(content).not.toContain("99.8%");
    expect(content).not.toContain("12,400+ đánh giá");

    // 2. Không chứa tên bác sĩ giả mạo hoặc bệnh nhân giả mạo
    expect(content).not.toContain("ThS. BS. Nguyễn Hoàng Nam");
    expect(content).not.toContain("Chị Hoàng Hà My");

    // 3. Không chứa huy hiệu HIPAA / SSL giả
    expect(content).not.toContain("HIPAA & SSL 256-bit");

    // 4. Có thẻ HTML lang="vi"
    const htmlLang = await page.getAttribute("html", "lang");
    expect(htmlLang).toBe("vi");
  });

  test("Hỗ trợ và xác nhận trước khi gửi SMS", async ({ page }) => {
    await page.route("**/api/portal/otp", (route) => route.fulfill({ json: { enabled: true } }));
    await page.goto(TARGET_URL);
    await expect(page.getByRole("link", { name: "Cần hỗ trợ truy cập?" })).toHaveAttribute("href", "/portal#ho-tro");
    const consent = page.getByRole("checkbox", { name: /đồng ý nhận mã xác thực qua SMS/ });
    await expect(consent).not.toBeChecked();
    await page.getByLabel("Số điện thoại đã liên kết").fill("0912 345 678");
    await page.getByRole("button", { name: "Nhận mã xác thực OTP" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Vui lòng xác nhận đồng ý nhận mã qua SMS.");
    await expect(consent).toBeFocused();
  });

  test("Ẩn SMS khi phòng khám chưa bật OTP", async ({ page }) => {
    await page.route("**/api/portal/otp", (route) => route.fulfill({ json: { enabled: false } }));
    const otpStatus = page.waitForResponse("**/api/portal/otp");
    await page.goto(TARGET_URL);
    await otpStatus;
    await expect(page.getByRole("link", { name: "Nhập mã phòng khám cấp" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nhận mã xác thực OTP" })).toHaveCount(0);
  });

  test("4. OTP chưa mở và giao diện nhập mã khi có phản hồi gửi thành công", async ({ page }) => {
    await page.route("**/api/portal/otp", (route) => route.fulfill({ json: { enabled: true } }));
    await page.route("**/api/portal/otp", (route) => route.fulfill({ json: { enabled: true } }));
    await page.route("**/api/auth/patient/send-otp", (route) => route.fulfill({
      status: 503, json: { detail: "Đăng nhập bằng OTP hiện chưa mở." }
    }), { times: 1 });
    await page.goto(TARGET_URL);
    await page.waitForLoadState("networkidle");

    // 1. Nhập số điện thoại hợp lệ và tick consent
    await page.fill("#patient-phone", "0912 345 678");
    await page.check('input[type="checkbox"]');

    // 2. Gửi yêu cầu OTP
    const otpResponse = page.waitForResponse((response) =>
      response.url().endsWith("/api/auth/patient/send-otp") && response.request().method() === "POST"
    );
    await page.click('button[type="submit"]');

    expect((await otpResponse).status()).toBe(503);
    await expect(page.getByRole("alert").filter({ hasText: "Đăng nhập bằng OTP hiện chưa mở" })).toBeVisible();
    await expect(page.locator('input[aria-label^="Chữ số xác thực"]')).toHaveCount(0);

    await page.route("**/api/auth/patient/send-otp", async (route) => {
      expect(route.request().postDataJSON()).toEqual({ phoneNumber: "0912345678" });
      await route.fulfill({ json: { success: true, message: "Yêu cầu gửi mã đã được tiếp nhận." } });
    }, { times: 1 });
    await page.click('button[type="submit"]');
    // 3. Chuyển sang màn hình OTP
    await expect(page.getByRole("heading", { name: "Xác thực mã bảo mật" })).toBeVisible();

    // 4. Hiển thị 6 ô nhập mã OTP
    const otpInputs = page.locator('input[aria-label^="Chữ số xác thực"]');
    await expect(otpInputs).toHaveCount(6);

    // 5. Hiển thị nút Gửi lại mã có đếm lùi thời gian
    await expect(page.locator("text=Gửi lại sau")).toBeVisible();

    // 6. Nút Đổi số quay lại bước 1
    const changePhoneBtn = page.locator("button:has-text('Đổi số')");
    await expect(changePhoneBtn).toBeVisible();
  });

  test("Mã phòng khám cấp và kiểm tra quyền truy cập cổng bệnh nhân", async ({ page, request }) => {
    await page.goto("/portal/dashboard");
    await expect(page).toHaveURL(/\/portal\/login$/);
    await page.getByRole("link", { name: "Nhập mã phòng khám cấp" }).click();
    await expect(page.getByRole("heading", { name: "Kích hoạt cổng bệnh nhân" })).toBeVisible();

    const sampleCode = "a".repeat(64);
    await page.goto(`/portal/activate#code=${sampleCode}`);
    await expect(page.getByLabel("Mã kích hoạt")).toHaveValue(sampleCode);
    await expect(page).toHaveURL(/\/portal\/activate$/);
    const forged = await request.post("/api/portal/session", {
      headers: { Origin: "https://other.example.test" }, data: { code: sampleCode }
    });
    expect(forged.status()).toBe(403);
    expect((await request.get("/api/portal/me")).status()).toBe(401);
  });

  test("5. Kiểm toán tiếp cận WCAG AA bằng Axe Core", async ({ page }) => {
    await page.goto(TARGET_URL);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    // Lọc các vi phạm nghiêm trọng (critical / serious)
    const seriousViolations = accessibilityScanResults.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious"
    );

    expect(seriousViolations).toEqual([]);
  });

});
