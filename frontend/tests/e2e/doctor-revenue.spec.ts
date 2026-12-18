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

test.describe("Doctor Revenue E2E (Real API + MongoDB)", () => {
  test("verifies date filters, KPIs, charts, doctor table, unattributed, and clinic isolation", async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
      if (process.env.CI) {
        throw new Error("E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD must be configured in CI.");
      }
      test.skip(true, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD environment variables to run locally.");
    }

    const tag = `DR-E2E-${Date.now()}`;

    const EMPTY_GUID = "00000000-0000-0000-0000-000000000000";

    try {
      // 1. Authenticate API client and ensure an active Clinic exists BEFORE UI login (fresh Staging DB has no clinics)
      const loginRes = await request.post(`${API_BASE}/api/v1/auth/login`, {
        data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
      });
      expect(loginRes.ok()).toBeTruthy();
      let token: string = (await loginRes.json()).accessToken;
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

      // 2. Login via UI (active clinic now exists in DB)
      await page.goto("/dental/login");
      await page.getByLabel(/Email/i).fill(ADMIN_EMAIL);
      await page.getByRole("textbox", { name: /Mật khẩu/i }).fill(ADMIN_PASSWORD);
      await page.getByRole("button", { name: /Đăng nhập/i }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/dental/login"), { timeout: 15_000 });

      // 3. Navigate to Doctor Revenue page via sidebar
      await page.getByRole("button", { name: "Tài chính" }).click();
      await page.getByRole("link", { name: /Doanh thu y bác sĩ/i }).first().click();
      await page.waitForURL((url) => url.pathname.includes("/dental/reports/doctor-revenue"), { timeout: 15_000 });
      await expect(page.getByRole("heading", { name: /Doanh thu y bác sĩ/i })).toBeVisible();
      await expect(page.getByText("Giá trị điều trị")).toBeVisible({ timeout: 15_000 });

      // 4. Rapid preset changes + invalid custom range check
      for (const preset of ["Hôm nay", "7 ngày qua", "Tháng trước", "Năm nay", "Tháng này"]) {
        await page.getByRole("button", { name: preset }).click();
      }
      await expect(page.getByText(/Không thể tải thống kê doanh thu bác sĩ/i)).toHaveCount(0);

      const today = todayLocalIso();
      await page.getByLabel("Từ ngày").fill("2099-12-31");
      await page.getByLabel("Đến ngày").fill("2020-01-01");
      await expect(page.getByText("Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.")).toBeVisible();
      await page.getByLabel("Từ ngày").fill(today);
      await page.getByLabel("Đến ngày").fill(today);
      await expect(page.getByText("Giá trị điều trị")).toBeVisible({ timeout: 15_000 });

      // 5. Provision Patient fixture via API
      const patientRes = await request.post(`${API_BASE}/api/v1/patients`, {
        headers,
        data: { fullName: `${tag} Patient`, patientCode: `DR-${tag.slice(-8)}` },
      });
      expect(patientRes.ok()).toBeTruthy();
      const patientId: string = (await patientRes.json()).id;

      // Capture baseline snapshot before seeding to assert exact deltas (not just LessThan)
      const beforeDrRes = await request.get(`${API_BASE}/api/v1/reports/doctor-revenue?preset=today`, { headers });
      expect(beforeDrRes.ok()).toBeTruthy();
      const beforeDr = await beforeDrRes.json();

      // Seed isolated Doctor + Completed TreatmentStep + Unattributed Completed TreatmentStep + Invoices (with Refund) + Clinic B data
      const doctorUserId = crypto.randomUUID();
      const doctorId = crypto.randomUUID();
      const clinicBId = crypto.randomUUID();
      const doctorBId = crypto.randomUUID();
      const planId = crypto.randomUUID();
      const stepId = crypto.randomUUID();
      const stepUnattrId = crypto.randomUUID();
      const stepClinicBId = crypto.randomUUID();
      const invId = crypto.randomUUID();
      const payId = crypto.randomUUID();
      const invUnattrId = crypto.randomUUID();
      const invClinicBId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      runMongosh(`
        const now = new Date("${nowIso}");
        const ticks = NumberLong((BigInt(now.getTime()) * 10000n + 621355968000000000n).toString());
        const dto = { DateTime: now, Ticks: ticks, Offset: NumberInt(0) };
        db.users.insertOne({
          _id: UUID("${doctorUserId}"),
          email: "${tag.toLowerCase()}@clinic.local",
          fullName: "${tag} Doctor",
          passwordHash: "e2e-unused",
          defaultClinicId: UUID("${clinicId}"),
          isActive: true,
          createdAt: dto,
          updatedAt: dto
        });
        db.doctors.insertMany([
          {
            _id: UUID("${doctorId}"),
            userId: UUID("${doctorUserId}"),
            clinicId: UUID("${clinicId}"),
            medicalLicenseNumber: "${tag}-LIC",
            yearsOfExperience: 5,
            specialty: "Phục hình",
            workSchedules: [],
            createdAt: dto,
            updatedAt: dto
          },
          {
            _id: UUID("${doctorBId}"),
            userId: UUID("${crypto.randomUUID()}"),
            clinicId: UUID("${clinicBId}"),
            medicalLicenseNumber: "${tag}-LIC-B",
            yearsOfExperience: 5,
            specialty: "Khác",
            workSchedules: [],
            createdAt: dto,
            updatedAt: dto
          }
        ]);
        db.treatmentPlans.insertOne({
          _id: UUID("${planId}"),
          patientId: UUID("${patientId}"),
          clinicId: UUID("${clinicId}"),
          doctorId: UUID("${doctorId}"),
          name: "${tag} Plan",
          estimatedCost: NumberDecimal("750000"),
          startDate: dto,
          status: "InProgress",
          totalOriginalCost: NumberDecimal("750000"),
          discountAmount: NumberDecimal("0"),
          finalAmount: NumberDecimal("750000"),
          createdAt: dto,
          updatedAt: dto
        });
        db.treatmentSteps.insertMany([
          {
            _id: UUID("${stepId}"),
            treatmentPlanId: UUID("${planId}"),
            clinicId: UUID("${clinicId}"),
            stepName: "${tag} Step",
            doctorId: UUID("${doctorId}"),
            cost: NumberDecimal("750000"),
            orderIndex: 1,
            status: "Completed",
            startedAt: dto,
            completedAt: dto,
            createdAt: dto,
            updatedAt: dto
          },
          {
            _id: UUID("${stepUnattrId}"),
            treatmentPlanId: UUID("${crypto.randomUUID()}"),
            clinicId: UUID("${clinicId}"),
            stepName: "${tag} Step",
            doctorId: null,
            cost: NumberDecimal("200000"),
            orderIndex: 1,
            status: "Completed",
            startedAt: dto,
            completedAt: dto,
            createdAt: dto,
            updatedAt: dto
          },
          {
            _id: UUID("${stepClinicBId}"),
            treatmentPlanId: UUID("${crypto.randomUUID()}"),
            clinicId: UUID("${clinicBId}"),
            stepName: "${tag} Step",
            doctorId: UUID("${doctorBId}"),
            cost: NumberDecimal("88000000"),
            orderIndex: 1,
            status: "Completed",
            startedAt: dto,
            completedAt: dto,
            createdAt: dto,
            updatedAt: dto
          }
        ]);
        db.invoices.insertMany([
          {
            _id: UUID("${invId}"),
            patientId: UUID("${patientId}"),
            clinicId: UUID("${clinicId}"),
            invoiceNumber: "${tag}-1",
            status: "PartiallyPaid",
            discountAmount: NumberDecimal("0"),
            discountPercent: NumberDecimal("0"),
            notes: "${tag}",
            issuedAt: dto,
            createdAt: dto,
            updatedAt: dto,
            lines: [{ Description: "${tag} Step", Quantity: 1, UnitPrice: NumberDecimal("750000"), TreatmentStepId: UUID("${stepId}"), DoctorId: UUID("${doctorId}") }],
            payments: [
              { _id: UUID("${payId}"), Amount: NumberDecimal("750000"), Method: "Cash", PaidAt: dto },
              { _id: UUID("${crypto.randomUUID()}"), Amount: NumberDecimal("-150000"), Method: "Cash", PaidAt: dto, RefundedPaymentId: UUID("${payId}"), Note: "${tag} Refund" }
            ]
          },
          {
            _id: UUID("${invUnattrId}"),
            patientId: UUID("${patientId}"),
            clinicId: UUID("${clinicId}"),
            invoiceNumber: "${tag}-U",
            status: "Paid",
            discountAmount: NumberDecimal("0"),
            discountPercent: NumberDecimal("0"),
            notes: "${tag}",
            issuedAt: dto,
            createdAt: dto,
            updatedAt: dto,
            lines: [{ Description: "${tag} Legacy", Quantity: 1, UnitPrice: NumberDecimal("120000") }],
            payments: [{ _id: UUID("${crypto.randomUUID()}"), Amount: NumberDecimal("120000"), Method: "Cash", PaidAt: dto }]
          },
          {
            _id: UUID("${invClinicBId}"),
            patientId: UUID("${patientId}"),
            clinicId: UUID("${clinicBId}"),
            invoiceNumber: "${tag}-B",
            status: "Paid",
            discountAmount: NumberDecimal("0"),
            discountPercent: NumberDecimal("0"),
            notes: "${tag}",
            issuedAt: dto,
            createdAt: dto,
            updatedAt: dto,
            lines: [{ Description: "${tag} Clinic B", Quantity: 1, UnitPrice: NumberDecimal("88000000"), DoctorId: UUID("${doctorBId}") }],
            payments: [{ _id: UUID("${crypto.randomUUID()}"), Amount: NumberDecimal("88000000"), Method: "Cash", PaidAt: dto }]
          }
        ]);
      `);

      // 5. Verify exact KPI values, Clinic B isolation, Refund, Unattributed, and Phase 2 reconciliation via API
      const [drRes, fdRes] = await Promise.all([
        request.get(`${API_BASE}/api/v1/reports/doctor-revenue?preset=today`, { headers }),
        request.get(`${API_BASE}/api/v1/reports/financial-dashboard?preset=today`, { headers }),
      ]);
      expect(drRes.ok()).toBeTruthy();
      expect(fdRes.ok()).toBeTruthy();
      const dr = await drRes.json();
      const fd = await fdRes.json();

      // Exact reconciliation with Phase 2 Financial Dashboard
      expect(dr.summary.totalInvoiced).toBe(fd.invoicedRevenue);
      expect(dr.summary.totalCollected).toBe(fd.collectedRevenue);

      // Clinic B (88M, doctorBId) must NOT appear in Clinic A doctors, totals, or Unattributed
      expect(dr.doctors.find((d: { doctorId: string }) => d.doctorId === doctorBId)).toBeUndefined();
      expect(dr.summary.totalCompletedTreatments).toBe(beforeDr.summary.totalCompletedTreatments + 2);
      expect(dr.summary.totalCompletedValue).toBe(beforeDr.summary.totalCompletedValue + 950_000);
      expect(dr.summary.totalInvoiced).toBe(beforeDr.summary.totalInvoiced + 870_000);
      expect(dr.summary.totalCollected).toBe(beforeDr.summary.totalCollected + 720_000);
      expect(dr.summary.totalRefunded).toBe(beforeDr.summary.totalRefunded + 150_000);

      // Exact seeded doctor metrics (750k invoiced, 750k - 150k = 600k collected, 150k refunded, 1 treatment 750k)
      const seededDoctor = dr.doctors.find((d: { doctorId: string }) => d.doctorId === doctorId);
      expect(seededDoctor).toBeTruthy();
      expect(seededDoctor.treatmentCount).toBe(1);
      expect(seededDoctor.completedTreatmentValue).toBe(750_000);
      expect(seededDoctor.invoicedAmount).toBe(750_000);
      expect(seededDoctor.collectedAmount).toBe(600_000);
      expect(seededDoctor.refundAmount).toBe(150_000);

      // Exact Unattributed deltas (1 completed treatment 200k + 120k invoiced/collected; 0 from Clinic B)
      expect(dr.summary.unattributedTreatmentCount).toBe(beforeDr.summary.unattributedTreatmentCount + 1);
      expect(dr.summary.unattributedCompletedValue).toBe(beforeDr.summary.unattributedCompletedValue + 200_000);
      expect(dr.summary.unattributedInvoiced).toBe(beforeDr.summary.unattributedInvoiced + 120_000);
      expect(dr.summary.unattributedCollected).toBe(beforeDr.summary.unattributedCollected + 120_000);

      // 6. Verify UI renders exact doctor row, Unattributed row, and charts
      await page.getByRole("button", { name: "7 ngày qua" }).click();
      await page.getByRole("button", { name: "Hôm nay" }).click();
      const doctorRow = page.locator("tr", { hasText: `${tag} Doctor` });
      await expect(doctorRow).toBeVisible({ timeout: 15_000 });
      await expect(doctorRow).toContainText("600.000");
      await expect(doctorRow).toContainText("150.000");
      const unattrRow = page.locator("tr", { hasText: "Chưa phân bổ bác sĩ (Unattributed)" });
      await expect(unattrRow).toBeVisible();
      await expect(unattrRow).toContainText("200.000");
      await expect(unattrRow).toContainText("120.000");
      await expect(page.locator("svg.recharts-surface").first()).toBeVisible();

      // Verify custom date-only range works without hardcoded frontend timezone offset
      await page.getByLabel("Từ ngày").fill(today);
      await page.getByLabel("Đến ngày").fill(today);
      await expect(page.locator("tr", { hasText: `${tag} Doctor` })).toBeVisible({ timeout: 15_000 });

      // Verify API invalid preset returns 400
      const invalidRes = await request.get(`${API_BASE}/api/v1/reports/doctor-revenue?preset=invalid`, { headers });
      expect(invalidRes.status()).toBe(400);
    } finally {
      try {
        runMongosh(`
          db.invoices.deleteMany({ notes: "${tag}" });
          db.treatmentSteps.deleteMany({ stepName: "${tag} Step" });
          db.treatmentPlans.deleteMany({ name: "${tag} Plan" });
          db.doctors.deleteMany({ medicalLicenseNumber: { $in: ["${tag}-LIC", "${tag}-LIC-B"] } });
          db.users.deleteMany({ email: "${tag.toLowerCase()}@clinic.local" });
          db.patients.deleteMany({ fullName: "${tag} Patient" });
        `);
      } catch (cleanupErr) {
        console.error("DoctorRevenue E2E cleanup warning:", cleanupErr);
      }
    }
  });
});
