import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function googleUnavailable(page: Page) {
  await page.route("**/api/portal/google", (route) => route.request().method() === "GET"
    ? route.fulfill({ json: { enabled: false } })
    : route.fulfill({ status: 503, json: { detail: "Phương thức đăng nhập này chưa được cấu hình." } }));
  await page.route("https://accounts.google.com/gsi/client", (route) => route.fulfill({
    contentType: "application/javascript", body: "window.google = { accounts: { id: {} } };",
  }));
}

test("Hiển thị đăng ký và đăng nhập riêng cho bệnh nhân", async ({ page }) => {
  await googleUnavailable(page);
  await page.goto("/portal/login");
  await expect(page.getByRole("heading", { name: "Đăng nhập sổ khám" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Đăng nhập bằng Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Microsoft/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Đăng nhập bằng email" }).click();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /nhân viên|quản trị/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Cần hỗ trợ truy cập?" })).toHaveAttribute("href", "/portal#ho-tro");

  await page.getByRole("link", { name: "Đăng ký tài khoản", exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/register$/);
  await expect(page.getByRole("heading", { name: "Đăng ký tài khoản" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Microsoft/ })).toHaveCount(0);
  await expect(page.getByText(/tạo hồ sơ tại chi nhánh và có thể đặt lịch ngay/i)).toBeVisible();
  await expect(page.getByRole("link", { name: "Đăng nhập", exact: true })).toHaveAttribute("href", "/portal/login");
});

for (const mode of ["register", "login"] as const) {
  test(`Gửi đúng thao tác Google khi ${mode}`, async ({ page }) => {
    const nonce = "A".repeat(64);
    let operation: string | undefined;
    await page.route("https://accounts.google.com/gsi/client", (route) => route.fulfill({
      contentType: "application/javascript",
      body: `
        let complete;
        window.google = { accounts: { id: {
          initialize(options) { complete = options.callback; },
          renderButton(parent, options) {
            const button = document.createElement("button");
            button.setAttribute("role", "button");
            button.style.width = options.width + "px";
            button.style.height = "40px";
            button.textContent = options.text;
            button.addEventListener("click", () => complete({ credential: "mock.google.proof" }));
            parent.append(button);
          }
        } } };
      `,
    }));
    await page.route("**/api/portal/google", (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true } });
      const proof = route.request().postDataJSON();
      if (proof.operation === "challenge") return route.fulfill({ json: { clientId: "mock", nonce } });
      operation = proof.operation;
      expect(proof.credential).toBe("mock.google.proof");
      return route.fulfill({ status: 204 });
    });
    await page.route(/\/portal\/booking(?:\?.*)?$/, (route) => route.fulfill({
      contentType: "text/html", body: "<title>Kiểm tra chuyển hướng đặt lịch</title>",
    }));
    await page.goto(`/portal/${mode}?returnUrl=%2Fportal%2Fbooking`);
    const googleButton = page.getByRole("button", { name: mode === "register" ? "signup_with" : "signin_with" });
    for (const width of [1280, 360, 820]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(async () => {
        const googleSize = await googleButton.boundingBox();
        const containerSize = await page.locator(".google-provider-button").boundingBox();
        return googleSize && containerSize
          ? Math.max(Math.abs(googleSize.width - Math.min(400, containerSize.width)), Math.abs(googleSize.height - 44))
          : 999;
      }).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await googleButton.click();
    await expect(page).toHaveURL(/\/portal\/booking$/);
    expect(operation).toBe(mode === "register" ? "register" : "session");
  });
}

test("Giữ đích đặt lịch và bảo vệ hồ sơ khi chưa có phiên", async ({ page, request }) => {
  await googleUnavailable(page);
  await page.goto("/portal/booking");
  await expect(page).toHaveURL(/\/portal\/login\?returnUrl=%2Fportal%2Fbooking$/);
  await page.getByRole("link", { name: "Đăng ký tài khoản" }).click();
  await expect(page).toHaveURL(/\/portal\/register\?returnUrl=%2Fportal%2Fbooking$/);
  await page.goto("/portal/account");
  await expect(page).toHaveURL(/\/portal\/login$/);
  expect((await request.get("/api/portal/me")).status()).toBe(401);
});

test("Đọc mã mời từ liên kết và từ chối yêu cầu từ origin khác", async ({ page, request }) => {
  const code = "a".repeat(64);
  await page.goto(`/portal/activate#code=${code}`);
  await expect(page.getByLabel("Mã kích hoạt")).toHaveValue(code);
  await expect(page).toHaveURL(/\/portal\/activate$/);
  for (const [path, data] of [
    ["/api/portal/session", { code, linkAccount: true }],
    ["/api/portal/google", { operation: "register", credential: "mock.google.proof" }],
  ] as const) {
    const attempt = await request.post(path, { headers: { Origin: "https://other.example.test" }, data });
    expect(attempt.status()).toBe(403);
  }
  expect((await request.get("/api/portal/microsoft")).status()).toBe(404);
  expect((await request.get("/api/portal/microsoft/callback?state=unknown&code=unused")).status()).toBe(404);
});

test("Kiểm tra khả năng tiếp cận trang tài khoản trên mobile", async ({ page }) => {
  await googleUnavailable(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/portal/register");
  await expect(page.getByRole("button", { name: "Đăng ký bằng Google" })).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});


test("Đăng ký và đăng nhập bằng email gửi đúng dữ liệu và giữ đích đặt lịch", async ({ page }) => {
  await googleUnavailable(page);
  await page.route(/\/portal\/booking(?:\?.*)?$/, route => route.fulfill({ contentType: "text/html", body: "<title>Booking</title>" }));
  await page.route(/\/portal\/dashboard(?:\?.*)?$/, route => route.fulfill({ contentType: "text/html", body: "<title>Dashboard</title>" }));
  let operation = "";
  await page.route("**/api/portal/email", route => {
    const body = route.request().postDataJSON();
    expect(body.email).toBe("patient@example.test");
    expect(body.password).toBe("sample-password");
    operation = body.operation;
    if (body.operation === "register") {
      expect(body.fullName).toBe("Bệnh nhân thử nghiệm");
      expect(body.confirmPassword).toBe("sample-password");
    }
    return route.fulfill({ status: 204 });
  });
  await page.goto("/portal/register?returnUrl=%2Fportal%2Fbooking");
  await page.getByLabel("Họ và tên").fill("Bệnh nhân thử nghiệm");
  await page.getByLabel("Email", { exact: true }).fill("patient@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("sample-password");
  await page.getByLabel("Xác nhận mật khẩu").fill("different-password");
  await page.getByRole("button", { name: "Đăng ký tài khoản", exact: true }).click();
  await expect(page.locator("#patient-form-error")).toContainText("Mật khẩu xác nhận chưa khớp.");
  await page.getByLabel("Xác nhận mật khẩu").fill("sample-password");
  await page.getByRole("button", { name: "Đăng ký tài khoản", exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/booking$/);
  expect(operation).toBe("register");

  await page.goto("/portal/login");
  await page.getByRole("button", { name: "Đăng nhập bằng email" }).click();
  await page.getByLabel("Email", { exact: true }).fill("patient@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("sample-password");
  await page.getByRole("button", { name: "Hiện mật khẩu" }).click();
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/dashboard$/);
  expect(operation).toBe("login");
});

test("Biểu tượng OAuth luôn hiển thị và báo rõ khi chưa cấu hình", async ({ page, request }) => {
  await googleUnavailable(page);
  await page.goto("/portal/register");
  const google = page.getByRole("button", { name: "Đăng ký bằng Google" });
  await expect(google.locator("img")).toHaveJSProperty("complete", true);
  await expect(google).toBeEnabled();
  await expect(page.getByRole("alert").filter({ hasText: "Phương thức đăng nhập này chưa được cấu hình." })).toBeVisible();
  const retry = page.waitForRequest((request) => request.url().endsWith("/api/portal/google") && request.method() === "POST");
  await google.click();
  expect((await retry).postDataJSON().operation).toBe("challenge");
  await expect(google).toBeEnabled();
  expect((await request.post("/api/portal/email", {
    headers: { Origin: "https://other.example.test" },
    data: { operation: "login", email: "a@example.test", password: "sample-password" },
  })).status()).toBe(403);
});

test("Bệnh nhân tự tạo hồ sơ rồi thấy badge chưa xác minh", async ({ page, context, baseURL }) => {
  await googleUnavailable(page);
  await context.addCookies([{ name: "dental_patient_session", value: "a".repeat(64), url: baseURL! }]);
  let linked = false;
  let profileBody: Record<string, unknown> | undefined;
  await page.route("**/api/portal/account", route => route.fulfill({
    json: { hasLinkedRecord: linked, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" }
  }));
  await page.route("**/api/portal/clinics", route => route.fulfill({
    json: [{ id: "11111111-1111-1111-1111-111111111111", name: "Nha khoa Trung tâm" }]
  }));
  await page.route("**/api/portal/profile", route => {
    profileBody = route.request().postDataJSON();
    linked = true;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/portal/me", route => route.fulfill({
    json: { fullName: "Bệnh nhân thử nghiệm", patientCode: null,
      clinicName: "Nha khoa Trung tâm", verificationStatus: "Pending" }
  }));
  await page.route("**/api/portal/doctors", route => route.fulfill({ json: [] }));
  await page.route("**/api/portal/appointments?*", route => route.fulfill({
    json: { items: [], page: 1, pageSize: 20, totalCount: 0 }
  }));
  await page.route("**/api/portal/prescriptions?*", route => route.fulfill({
    json: { items: [], page: 1, pageSize: 20, totalCount: 0 }
  }));
  await page.route("**/api/portal/medical-history", route => route.fulfill({ json: [] }));
  await page.route("**/api/portal/odontogram", route => route.fulfill({ json: [] }));

  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/portal/dashboard");
  await expect(page.getByRole("heading", { name: "Chưa liên kết hồ sơ" })).toBeVisible();
  await page.getByRole("link", { name: /Tạo hồ sơ tại chi nhánh/i }).click();
  await expect(page).toHaveURL(/\/portal\/booking$/);
  await expect(page.getByRole("heading", { name: "Tạo hồ sơ tại phòng khám" })).toBeVisible();
  await expect(page.getByLabel("Họ và tên")).toHaveValue("Bệnh nhân thử nghiệm");
  await page.getByLabel("Số điện thoại").fill("0901234567");
  await page.getByLabel(/đồng ý để phòng khám lưu thông tin/i).check();

  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.getByRole("button", { name: "Tạo hồ sơ và vào sổ khám" }).click();

  await expect.poll(() => profileBody).toBeTruthy();
  expect(profileBody).toMatchObject({
    clinicId: "11111111-1111-1111-1111-111111111111",
    fullName: "Bệnh nhân thử nghiệm",
    phoneNumber: "0901234567",
    consent: true
  });
  // Wait for PortalOnboarding's onCreated() -> window.location.reload() on /portal/booking to complete
  await expect(page.getByRole("heading", { level: 1, name: "Đặt lịch khám" })).toBeVisible();
  await page.goto("/portal/records");
  await expect(page.getByText(/Chưa xác minh/)).toBeVisible();
});

test("Báo lỗi khi tài khoản đã có hồ sơ trong lúc tạo", async ({ page, context, baseURL }) => {
  await googleUnavailable(page);
  await context.addCookies([{ name: "dental_patient_session", value: "b".repeat(64), url: baseURL! }]);
  await page.route("**/api/portal/account", route => route.fulfill({
    json: { hasLinkedRecord: false, profileRequired: false, profiles: [], fullName: "Bệnh nhân thử nghiệm" }
  }));
  await page.route("**/api/portal/clinics", route => route.fulfill({
    json: [{ id: "11111111-1111-1111-1111-111111111111", name: "Nha khoa Trung tâm" }]
  }));
  await page.route("**/api/portal/doctors", route => route.fulfill({ json: [] }));
  await page.route("**/api/portal/appointments?*", route => route.fulfill({
    json: { items: [], page: 1, pageSize: 20, totalCount: 0 }
  }));
  await page.route("**/api/portal/profile", route => route.fulfill({
    status: 409, contentType: "application/problem+json",
    json: { title: "portal.profile_exists", detail: "Tài khoản đã có hồ sơ bệnh nhân." }
  }));

  await page.goto("/portal/booking");
  await page.getByLabel("Số điện thoại").fill("0901234567");
  await page.getByLabel(/đồng ý để phòng khám lưu thông tin/i).check();
  await page.getByRole("button", { name: "Tạo hồ sơ và vào sổ khám" }).click();

  await expect(page.locator("#onboarding-error")).toContainText("Tài khoản đã có hồ sơ. Tải lại trang để tiếp tục.");
  await expect(page.getByRole("link", { name: "Mở tài khoản" })).toHaveAttribute("href", "/portal/account");
});
