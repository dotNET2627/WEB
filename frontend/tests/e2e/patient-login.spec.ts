import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function providerConfig(page: Page, google: boolean, microsoft: boolean) {
  await page.route("**/api/portal/google", (route) => route.fulfill({ json: { enabled: google } }));
  await page.route("**/api/portal/microsoft", (route) => route.fulfill({ json: { enabled: microsoft } }));
}

test("Hiển thị đăng ký và đăng nhập riêng cho bệnh nhân", async ({ page }) => {
  await providerConfig(page, false, false);
  await page.goto("/portal/login");
  await expect(page.getByRole("heading", { name: "Đăng nhập sổ khám" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Đăng nhập bằng Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Đăng nhập bằng Microsoft" })).toBeVisible();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /nhân viên|quản trị/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Cần hỗ trợ truy cập?" })).toHaveAttribute("href", "/portal#ho-tro");

  await page.getByRole("link", { name: "Đăng ký tài khoản", exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/register$/);
  await expect(page.getByRole("heading", { name: "Đăng ký tài khoản" })).toBeVisible();
  await expect(page.getByText(/liên kết hồ sơ bằng mã do phòng khám cấp/i)).toBeVisible();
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
    await page.route("**/api/portal/microsoft", (route) => route.fulfill({ json: { enabled: true } }));
    await page.route(/\/portal\/account(?:\?.*)?$/, (route) => route.fulfill({
      contentType: "text/html", body: "<title>Kiểm tra chuyển hướng tài khoản</title>",
    }));
    await page.goto(`/portal/${mode}?returnUrl=%2Fportal%2Fbooking`);
    await expect(page.getByRole("button", { name: mode === "register" ? "Đăng ký bằng Microsoft" : "Đăng nhập bằng Microsoft" })).toBeVisible();
    await page.getByRole("button", { name: mode === "register" ? "signup_with" : "signin_with" }).click();
    await expect(page).toHaveURL(/\/portal\/account\?returnUrl=%2Fportal%2Fbooking$/);
    expect(operation).toBe(mode === "register" ? "register" : "session");
  });
}

test("Giữ đích đặt lịch và bảo vệ hồ sơ khi chưa có phiên", async ({ page, request }) => {
  await providerConfig(page, false, false);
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
    ["/api/portal/microsoft", { mode: "register" }],
  ] as const) {
    const attempt = await request.post(path, { headers: { Origin: "https://other.example.test" }, data });
    expect(attempt.status()).toBe(403);
  }
  const callback = await request.get("/api/portal/microsoft/callback?state=unknown&code=unused", { maxRedirects: 0 });
  expect(callback.status()).toBe(303);
  expect(callback.headers().location).toMatch(/\/portal\/login\?error=microsoft_failed$/);
  expect(callback.headers()["set-cookie"]).toBeUndefined();
});

test("Kiểm tra khả năng tiếp cận trang tài khoản trên mobile", async ({ page }) => {
  await providerConfig(page, false, true);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/portal/register");
  await expect(page.getByRole("button", { name: "Đăng ký bằng Microsoft" })).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});


test("Đăng ký và đăng nhập bằng email gửi đúng dữ liệu và giữ đích đặt lịch", async ({ page }) => {
  await providerConfig(page, false, false);
  await page.route(/\/portal\/account(?:\?.*)?$/, route => route.fulfill({ contentType: "text/html", body: "<title>Account</title>" }));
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
  await expect(page).toHaveURL(/\/portal\/account\?returnUrl=%2Fportal%2Fbooking$/);
  expect(operation).toBe("register");

  await page.goto("/portal/login");
  await page.getByLabel("Email", { exact: true }).fill("patient@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("sample-password");
  await page.getByRole("button", { name: "Hiện mật khẩu" }).click();
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/account$/);
  expect(operation).toBe("login");
});

test("Biểu tượng OAuth luôn hiển thị và báo rõ khi chưa cấu hình", async ({ page, request }) => {
  await providerConfig(page, false, false);
  await page.goto("/portal/register");
  const google = page.getByRole("button", { name: "Đăng ký bằng Google" });
  await expect(google.locator("img")).toHaveJSProperty("complete", true);
  await expect(google).toBeDisabled();
  await expect(page.getByRole("button", { name: "Đăng ký bằng Microsoft" })).toBeDisabled();
  await expect(page.locator("#portal-provider-note")).toContainText("Google và Microsoft tạm thời chưa dùng được");
  expect((await request.post("/api/portal/email", {
    headers: { Origin: "https://other.example.test" },
    data: { operation: "login", email: "a@example.test", password: "sample-password" },
  })).status()).toBe(403);
});
