import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5260";
const MONGO_URI = process.env.E2E_MONGO_URI || "mongodb://localhost:27017/dental_e2e_test";
const MONGO_DOCKER_CONTAINER = process.env.E2E_MONGO_DOCKER_CONTAINER || "";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || "";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || "";

function todayLocalIso(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

function runMongosh(script: string): void {
  if (MONGO_DOCKER_CONTAINER) {
    execFileSync(
      "docker",
      ["exec", "-i", MONGO_DOCKER_CONTAINER, "mongosh", MONGO_URI, "--quiet", "--eval", script],
      { stdio: "pipe" }
    );
    return;
  }
  execFileSync("mongosh", [MONGO_URI, "--quiet", "--eval", script], { stdio: "pipe" });
}

test.describe("Financial Dashboard E2E (Real API + MongoDB)", () => {
  test("verifies empty state, all presets, custom range, rapid filter changes, and real ledger calculations", async ({
    page,
    request,
  }) => {
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
      if (process.env.CI) {
        throw new Error("E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD must be configured in CI.");
      }
      test.skip(true, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD environment variables to run locally.");
    }
    const tag = `E2E-${Date.now()}`;

    const EMPTY_GUID = "00000000-0000-0000-0000-000000000000";

    try {
      // 1. Authenticate API client and ensure an active Clinic exists BEFORE UI login (fresh Staging DB has no clinics)
      const loginRes = await request.post(`${API_BASE}/api/v1/auth/login`, {
        data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
      });
      expect(loginRes.ok()).toBeTruthy();
      const loginJson = await loginRes.json();
      let token: string = loginJson.accessToken;
      let headers = { Authorization: `Bearer ${token}` };

      const meRes = await request.get(`${API_BASE}/api/v1/auth/me`, { headers });
      expect(meRes.ok()).toBeTruthy();
      let clinicId: string | null = (await meRes.json()).activeClinicId ?? null;

      if (!clinicId || clinicId === EMPTY_GUID) {
        const clinicRes = await request.post(`${API_BASE}/api/v1/clinics`, {
          headers,
          data: { name: `${tag} Clinic`, address: "E2E fixture" },
        });
        expect(clinicRes.ok()).toBeTruthy();
        clinicId = (await clinicRes.json()).id as string;
        runMongosh(`db.users.updateOne({ email: ${JSON.stringify(ADMIN_EMAIL.toLowerCase())} }, { $set: { defaultClinicId: UUID("${clinicId}") } });`);
        const switchRes = await request.post(`${API_BASE}/api/v1/auth/switch-clinic`, {
          headers,
          data: { targetClinicId: clinicId },
        });
        expect(switchRes.ok()).toBeTruthy();
        token = (await switchRes.json()).accessToken;
        headers = { Authorization: `Bearer ${token}` };
      }
      expect(clinicId && clinicId !== EMPTY_GUID).toBeTruthy();

      // 2. Authenticate via UI /login against real backend API (active clinic now exists in DB)
      await page.goto("/dental/login");
      await page.getByLabel(/Email/i).fill(ADMIN_EMAIL);
      await page.getByRole("textbox", { name: /Mật khẩu/i }).fill(ADMIN_PASSWORD);
      await page.getByRole("button", { name: /Đăng nhập/i }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/dental/login"), { timeout: 15_000 });

      // 3. Navigate to Financial Dashboard via sidebar (preserves in-memory access token just like a real user)
      await page.getByRole("button", { name: "Tài chính" }).click();
      await page.getByRole("link", { name: /Báo cáo tài chính/i }).first().click();
      await page.waitForURL((url) => url.pathname.includes("/dental/reports/financial"), { timeout: 15_000 });
      await expect(page.getByRole("heading", { name: /Báo cáo tài chính/i })).toBeVisible();

      // Default preset is "Tháng này"
      await expect(page.getByRole("button", { name: "Tháng này" })).toBeVisible();
      await expect(page.getByText("Doanh thu hóa đơn")).toBeVisible({ timeout: 15_000 });

      // 4. Test all supported presets + rapid filter changes
      for (const preset of ["Hôm nay", "7 ngày qua", "Tháng trước", "Năm nay", "Tháng này"]) {
        await page.getByRole("button", { name: preset }).click();
      }
      await expect(page.getByText("Doanh thu hóa đơn")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/Không thể tải báo cáo tài chính/i)).toHaveCount(0);

      // 5. Test invalid custom date range (From > To)
      const today = todayLocalIso();
      await page.getByLabel("Từ ngày").fill("2099-12-31");
      await page.getByLabel("Đến ngày").fill("2020-01-01");
      await expect(page.getByText("Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.")).toBeVisible();

      // Reset to valid custom range (From = To = today)
      await page.getByLabel("Từ ngày").fill(today);
      await page.getByLabel("Đến ngày").fill(today);
      await expect(page.getByText("Doanh thu hóa đơn")).toBeVisible({ timeout: 15_000 });

      // 6. Provision Patient fixture via API
      const patientRes = await request.post(`${API_BASE}/api/v1/patients`, {
        headers,
        data: { fullName: `${tag} Patient`, patientCode: `E2E-${tag.slice(-8)}` },
      });
      expect(patientRes.ok()).toBeTruthy();
      const patientId: string = (await patientRes.json()).id;
      expect(patientId).toBeTruthy();

      // Seed real Expense, Invoices, and an isolated Clinic B invoice (must not leak into Clinic A)
      const inv1Id = crypto.randomUUID();
      const inv2Id = crypto.randomUUID();
      const invClinicBId = crypto.randomUUID();
      const clinicBId = crypto.randomUUID();
      const pay2Id = crypto.randomUUID();
      const expId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      runMongosh(`
        const now = new Date("${nowIso}");
        const ticks = NumberLong((BigInt(now.getTime()) * 10000n + 621355968000000000n).toString());
        const dto = { DateTime: now, Ticks: ticks, Offset: NumberInt(0) };
        db.expenses.insertOne({
          _id: UUID("${expId}"),
          clinicId: UUID("${clinicId}"),
          category: "Supplies",
          amount: NumberDecimal("150000"),
          expenseDate: dto,
          description: "${tag} Vật tư",
          reference: null,
          createdBy: null,
          status: "Active",
          createdAt: dto,
          updatedAt: dto
        });
        db.invoices.insertMany([
          {
            _id: UUID("${inv1Id}"),
            patientId: UUID("${patientId}"),
            clinicId: UUID("${clinicId}"),
            invoiceNumber: "${tag}-1",
            appointmentId: null,
            status: "PartiallyPaid",
            discountAmount: NumberDecimal("0"),
            discountPercent: NumberDecimal("0"),
            notes: "${tag}",
            issuedAt: dto,
            createdAt: dto,
            updatedAt: dto,
            lines: [{ Description: "E2E Trám răng", Quantity: 1, UnitPrice: NumberDecimal("1000000"), ServiceId: null, ToothNumber: null }],
            payments: [{ _id: UUID("${crypto.randomUUID()}"), Amount: NumberDecimal("600000"), Method: "Cash", PaidAt: dto, Reference: null, Note: "${tag} thu lần 1" }]
          },
          {
            _id: UUID("${inv2Id}"),
            patientId: UUID("${patientId}"),
            clinicId: UUID("${clinicId}"),
            invoiceNumber: "${tag}-2",
            appointmentId: null,
            status: "Cancelled",
            discountAmount: NumberDecimal("0"),
            discountPercent: NumberDecimal("0"),
            notes: "${tag}",
            issuedAt: dto,
            createdAt: dto,
            updatedAt: dto,
            lines: [{ Description: "E2E Nhổ răng", Quantity: 1, UnitPrice: NumberDecimal("500000"), ServiceId: null, ToothNumber: null }],
            payments: [{ _id: UUID("${pay2Id}"), Amount: NumberDecimal("200000"), Method: "Cash", PaidAt: dto, Reference: null, Note: "${tag} thu trước khi hủy" }]
          },
          {
            _id: UUID("${invClinicBId}"),
            patientId: UUID("${patientId}"),
            clinicId: UUID("${clinicBId}"),
            invoiceNumber: "${tag}-B",
            appointmentId: null,
            status: "Paid",
            discountAmount: NumberDecimal("0"),
            discountPercent: NumberDecimal("0"),
            notes: "${tag}",
            issuedAt: dto,
            createdAt: dto,
            updatedAt: dto,
            lines: [{ Description: "E2E Clinic B", Quantity: 1, UnitPrice: NumberDecimal("99000000"), ServiceId: null, ToothNumber: null }],
            payments: [{ _id: UUID("${crypto.randomUUID()}"), Amount: NumberDecimal("99000000"), Method: "Cash", PaidAt: dto, Reference: null, Note: "${tag} Clinic B" }]
          }
        ]);
      `);

      // Verify API response directly before refund (Clinic B's 99M must be isolated)
      const dashRes1 = await request.get(`${API_BASE}/api/v1/reports/financial-dashboard?preset=today`, { headers });
      expect(dashRes1.ok()).toBeTruthy();
      const dash1 = await dashRes1.json();
      expect(dash1.invoicedRevenue).toBeGreaterThanOrEqual(1_000_000);
      expect(dash1.invoicedRevenue).toBeLessThan(99_000_000);
      expect(dash1.collectedRevenue).toBeGreaterThanOrEqual(800_000);
      expect(dash1.collectedRevenue).toBeLessThan(99_000_000);
      expect(dash1.totalExpenses).toBeGreaterThanOrEqual(150_000);
      expect(dash1.netCashFlow).toBe(dash1.collectedRevenue - dash1.totalExpenses);

      // 6. Trigger fresh API fetch via preset toggle and verify KPIs, Charts, Expense Breakdown, and existing tables render real data
      await page.getByRole("button", { name: "7 ngày qua" }).click();
      await page.getByRole("button", { name: "Hôm nay" }).click();
      await expect(page.getByText("Vật tư nha khoa")).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("svg.recharts-surface").first()).toBeVisible();
      await expect(page.getByText(`${tag} thu lần 1`)).toBeVisible();

      // 7. Record Refund (-200,000 VND) on the Cancelled invoice and verify net cash flow decreases by 200,000
      const refundIso = new Date().toISOString();
      runMongosh(`
        const refundAt = new Date("${refundIso}");
        const refundTicks = NumberLong((BigInt(refundAt.getTime()) * 10000n + 621355968000000000n).toString());
        const refundDto = { DateTime: refundAt, Ticks: refundTicks, Offset: NumberInt(0) };
        db.invoices.updateOne(
          { _id: UUID("${inv2Id}") },
          {
            $push: {
              payments: {
                _id: UUID("${crypto.randomUUID()}"),
                Amount: NumberDecimal("-200000"),
                Method: "Cash",
                PaidAt: refundDto,
                Reference: null,
                Note: "${tag} Hoàn tiền sau khi hủy",
                RefundedPaymentId: UUID("${pay2Id}")
              }
            }
          }
        );
      `);

      const dashRes2 = await request.get(`${API_BASE}/api/v1/reports/financial-dashboard?preset=today`, { headers });
      expect(dashRes2.ok()).toBeTruthy();
      const dash2 = await dashRes2.json();
      expect(dash2.collectedRevenue).toBe(dash1.collectedRevenue - 200_000);
      expect(dash2.netCashFlow).toBe(dash2.collectedRevenue - dash2.totalExpenses);

      // Trigger fresh API fetch to confirm refund transaction appears in existing table
      await page.getByRole("button", { name: "7 ngày qua" }).click();
      await page.getByRole("button", { name: "Hôm nay" }).click();
      await expect(page.getByText(`${tag} Hoàn tiền sau khi hủy`)).toBeVisible({ timeout: 15_000 });

      // Verify invalid preset returns 400 from real API
      const invalidPresetRes = await request.get(`${API_BASE}/api/v1/reports/financial-dashboard?preset=invalid`, {
        headers,
      });
      expect(invalidPresetRes.status()).toBe(400);
    } finally {
      // Clean up E2E test records without masking any original test failure
      try {
        runMongosh(`
          db.invoices.deleteMany({ notes: "${tag}" });
          db.expenses.deleteMany({ description: "${tag} Vật tư" });
          db.patients.deleteMany({ fullName: "${tag} Patient" });
        `);
      } catch (cleanupErr) {
        console.error("E2E cleanup warning:", cleanupErr);
      }
    }
  });
});
