import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { nativeDicom } from "../../frontend/tests/fixtures/native-dicom.mjs";

const phase = process.argv[2];
assert.ok(["prepare", "verify"].includes(phase), "Choose prepare or verify.");
const origin = new URL(process.env.DENTAL_RECOVERY_URL ?? "");
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname), "Use an isolated local API.");
const statePath = process.env.DENTAL_RECOVERY_STATE;
assert.ok(statePath && isAbsolute(statePath), "Set an absolute state file path in the fixture directory.");
const password = process.env.DENTAL_RELEASE_ADMIN_PASSWORD;
assert.ok(password, "Set the synthetic bootstrap administrator password.");
const key = process.env.DENTAL_TRANSFER_SMOKE_KEY;
assert.match(key ?? "", /^[a-f0-9]{64}$/i, "Set the synthetic qa channel signing key.");
const clinicId = process.env.DENTAL_RECOVERY_CLINIC_ID;
assert.match(clinicId ?? "", /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/, "Set the isolated clinic GUID.");
const bankAccount = "0000000123";
const amount = 50_000;

async function request(path, { method = "GET", status = 200, authorization, cookie, json, body, headers } = {}) {
  const response = await fetch(new URL(path, origin), {
    method, redirect: "manual", signal: AbortSignal.timeout(10_000),
    headers: {
      ...(authorization ? { Authorization: authorization } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...headers
    },
    body: json ? JSON.stringify(json) : body
  });
  assert.equal(response.status, status, method + " " + path);
  return response;
}

const api = (path, options) => request("/api/v1" + path, options);
const read = async (path, options) => (await api(path, options)).json();
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function refreshCookie(response) {
  const cookie = response.headers.getSetCookie().find((item) => item.startsWith("refreshToken="));
  assert.ok(cookie, "Expected a new staff refresh token.");
  return cookie.split(";")[0];
}

function refresh(cookie, status = 200) {
  return api("/auth/refresh-token", {
    method: "POST", cookie, status, headers: { "X-Clinic-Id": clinicId }
  });
}

async function sendCredit(body) {
  const timestamp = String(Math.floor(Date.now() / 1_000));
  const signature = createHmac("sha256", Buffer.from(key, "hex"))
    .update("qa\n" + timestamp + "\n")
    .update(body)
    .digest("hex");
  return read("/integrations/bank-transfers/qa", {
    method: "POST", body, headers: {
      "Content-Type": "application/json",
      "X-Transfer-Timestamp": timestamp,
      "X-Transfer-Signature": signature
    }
  });
}

const redeem = (code, status = 200) => read("/portal/auth/redeem", { method: "POST", json: { code }, status });
const profile = (token, status = 200) => read("/portal/me", { authorization: "Portal " + token, status });
const patientPath = (id) => "/patients/" + id;

await request("/health/live");
assert.equal((await (await request("/health")).json()).status, "healthy");
const state = phase === "verify" ? JSON.parse(await readFile(statePath, "utf8")) : null;
if (state) {
  await refresh(state.staffCookie, 401);
  await profile(state.portalToken, 401);
  await redeem(state.pendingCode, 401);
}

const login = await api("/auth/login", {
  method: "POST", json: { email: "qa-admin@example.test", password, rememberMe: true }
});
const active = await read("/auth/switch-clinic", {
  method: "POST", authorization: "Bearer " + (await login.json()).accessToken,
  json: { targetClinicId: clinicId }
});
assert.equal(active.clinicId, clinicId);
const staff = { authorization: "Bearer " + active.accessToken };
const inbox = () => read("/invoices/bank-transfers", staff);
assert.equal((await inbox()).enabled, true, "The isolated qa channel must be enabled.");
const invite = (id) => read(patientPath(id) + "/portal-access/invite", { ...staff, method: "POST" });

if (!state) {
  const staffCookie = refreshCookie(await refresh(refreshCookie(login)));
  const nonce = randomUUID().slice(0, 8);
  const patientCode = "RECOVERY-" + nonce + "-A";
  const createPatient = (suffix, code) => read("/patients", {
    ...staff, method: "POST", status: 201,
    json: { fullName: "Synthetic recovery fixture " + suffix, patientCode: code }
  });
  const patient = await createPatient("A", patientCode);
  const pending = await createPatient("B", "RECOVERY-" + nonce + "-B");
  const { token: portalToken } = await redeem((await invite(patient.id)).code);
  assert.equal((await profile(portalToken)).patientCode, patientCode);
  const { code: pendingCode } = await invite(pending.id);
  assert.ok(pendingCode);

  const dicom = nativeDicom({ frames: 2, samples: [0, 64, 128, 255, 255, 128, 64, 0] });
  const form = new FormData();
  form.set("file", new Blob([dicom], { type: "application/dicom" }), "synthetic.dcm");
  form.set("type", "xray");
  form.set("title", "Synthetic recovery image");
  const image = await read(patientPath(patient.id) + "/images", { ...staff, method: "POST", status: 201, body: form });
  const imagePath = patientPath(patient.id) + "/images/" + image.id + "/content";
  const imageDigest = sha256(dicom);
  assert.equal(sha256(await (await api(imagePath, staff)).bytes()), imageDigest);

  const invoice = await read("/invoices", {
    ...staff, method: "POST", status: 201,
    json: { patientId: patient.id, lines: [{ description: "Synthetic recovery service", unitPrice: 200_000, quantity: 1 }] }
  });
  const invoicePath = "/invoices/" + invoice.id;
  const qr = await read(invoicePath + "/vietqr", staff);
  assert.equal(qr.accountNumber, bankAccount);
  assert.equal(qr.automaticReconciliation, true);
  const credit = JSON.stringify({
    bankBin: "970436", accountNumber: bankAccount, reference: "RECOVERY-" + nonce,
    amount, currency: "VND", memo: qr.description, bankPaidAt: new Date().toISOString()
  });
  const receipt = await sendCredit(credit);
  assert.equal(receipt.status, "Applied");
  const paid = await read(invoicePath, staff);
  assert.equal(paid.paidAmount, amount);
  assert.equal(paid.payments.length, 1);
  assert.ok(paid.payments[0].id);
  await writeFile(statePath, JSON.stringify({
    staffCookie, portalToken, pendingCode, patientId: patient.id, patientCode,
    imagePath, imageDigest, invoicePath, payment: paid.payments[0], credit, receipt
  }), { mode: 0o600, flag: "wx" });
  console.log("Recovery fixture prepared: active sessions, pending invitation, DICOM, invoice and applied bank transfer.");
} else {
  assert.equal((await read(patientPath(state.patientId), staff)).patientCode, state.patientCode);
  const image = await api(state.imagePath, staff);
  assert.equal(image.headers.get("content-type"), "application/dicom");
  assert.equal(sha256(await image.bytes()), state.imageDigest);
  const saved = await inbox();
  assert.ok(saved.items.some((item) => item.id === state.receipt.id && item.status === "Applied"));
  assert.deepEqual((await read(state.invoicePath, staff)).payments, [state.payment]);
  assert.deepEqual(await sendCredit(state.credit), state.receipt);
  const replayed = await read(state.invoicePath, staff);
  assert.deepEqual(replayed.payments, [state.payment]);
  assert.equal(replayed.paidAmount, amount);
  assert.equal((await inbox()).totalCount, saved.totalCount);
  const { token } = await redeem((await invite(state.patientId)).code);
  assert.equal((await profile(token)).patientCode, state.patientCode);
  await refresh(refreshCookie(login));
  console.log("Recovery passed: old credentials rejected, new sessions accepted, DICOM SHA-256 preserved, webhook replay kept one payment.");
}
