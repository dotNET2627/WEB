import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";

const origin = new URL(process.env.DENTAL_SMOKE_URL ?? "");
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname), "Use an isolated local API.");
const key = process.env.DENTAL_TRANSFER_SMOKE_KEY;
assert.match(key ?? "", /^[a-f0-9]{64}$/i, "Set the synthetic channel's signing key.");
const bankBin = "970436";
const accountNumber = "0000000123";
const integration = "/integrations/bank-transfers/qa";
const inbox = "/invoices/bank-transfers";
const nonce = randomUUID().slice(0, 8);

async function api(path, { method = "GET", json, body, headers = {}, token, status = 200 } = {}) {
  const response = await fetch(new URL("/api/v1" + path, origin), {
    method,
    headers: {
      ...((body || json) ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...headers
    },
    body: body ?? (json ? JSON.stringify(json) : undefined)
  });
  const data = await response.json().catch(() => undefined);
  assert.equal(response.status, status, method + " " + path + " " + (data?.title ?? ""));
  return data;
}

function signed(body, seconds = Math.floor(Date.now() / 1000)) {
  return {
    "X-Transfer-Timestamp": String(seconds),
    "X-Transfer-Signature": createHmac("sha256", Buffer.from(key, "hex"))
      .update("qa\n" + seconds + "\n")
      .update(body)
      .digest("hex")
  };
}

function sendCredit(credit, status = 200, failure) {
  const body = JSON.stringify(credit);
  const headers = signed(body, failure === "stale" ? 1 : undefined);
  if (failure === "signature") headers["X-Transfer-Signature"] = "0".repeat(64);
  return api(integration, { method: "POST", body, headers, status });
}

const initial = await api("/auth/login", {
  method: "POST", json: { email: "admin@clinic.vn", password: "Password123!" }
});
const token = initial.accessToken;
const post = (path, json, status = 201) => api(path, { method: "POST", token, json, status });
const list = () => api(inbox, { token });
await api(inbox, { status: 401 });
assert.equal((await list()).enabled, true, "Set the synthetic qa channel on the administrator's test clinic.");
const patient = await post("/patients", { fullName: "Synthetic VietQR Patient", patientCode: "BANK-" + nonce });
const makeInvoice = async (total = 200_000) => (await post("/invoices", {
  patientId: patient.id, lines: [{ description: "Synthetic billing service", quantity: 1, unitPrice: total }]
})).id;
const qr = (id) => api("/invoices/" + id + "/vietqr", { token });
const details = (id) => api("/invoices/" + id, { token });
const amount = 50_000;
const payment = (id, reference, expected = 204) => post("/invoices/" + id + "/payments", { amount, method: "Transfer", reference }, expected);
const bankCredit = (reference, memo, value = amount) => ({
  bankBin, accountNumber, reference: nonce + "-" + reference, amount: value, currency: "VND", memo,
  bankPaidAt: new Date().toISOString()
});

const first = await makeInvoice();
const firstQr = await qr(first);
assert.equal(firstQr.accountNumber, accountNumber);
assert.equal(firstQr.automaticReconciliation, true);
assert.match(firstQr.description, /^[0-9A-Z]{25}$/);
const firstCredit = bankCredit("AUTO+.", firstQr.description);
await sendCredit(firstCredit, 401, "signature");
await sendCredit(firstCredit, 401, "stale");
await sendCredit({ ...firstCredit, accountNumber: "1111111111" }, 400);
assert.equal((await details(first)).paidAmount, 0);
await payment(first, firstQr.description, 400);
await payment(first, null, 400);

const repeated = await Promise.all(Array.from({ length: 6 }, () => sendCredit(firstCredit)));
assert.ok(repeated.every((item) => item.status === "Applied" && item.id === repeated[0].id));
await sendCredit({ ...firstCredit, amount: amount + 1 }, 409);
assert.equal((await details(first)).payments.length, 1);
await payment(first, firstCredit.reference);
assert.equal((await details(first)).paidAmount, amount);
const separate = await makeInvoice();
await payment(separate, firstCredit.reference, 409);
assert.equal((await details(separate)).paidAmount, 0);

const manualInvoice = await makeInvoice();
const manualCredit = bankCredit("MANUAL", (await qr(manualInvoice)).description);
await payment(manualInvoice, manualCredit.reference);
const existingPayment = (await details(manualInvoice)).payments[0];
assert.equal((await sendCredit(manualCredit)).status, "Matched");
assert.equal((await details(manualInvoice)).payments[0].id, existingPayment.id);

const raceInvoice = await makeInvoice();
const raceCredit = bankCredit("RACE", (await qr(raceInvoice)).description);
const [raceResult] = await Promise.all([sendCredit(raceCredit), payment(raceInvoice, raceCredit.reference)]);
assert.ok(["Applied", "Matched"].includes(raceResult.status));
assert.equal((await details(raceInvoice)).payments.length, 1);

const largerCredit = bankCredit("OVER", firstQr.description, 300_000);
const reviewBalance = await sendCredit(largerCredit);
assert.deepEqual([reviewBalance.status, reviewBalance.reviewReason], ["NeedsReview", "invoice.overpayment"]);
const manualMismatch = bankCredit("BAD-MANUAL", (await qr(manualInvoice)).description, amount + 1);
await payment(manualInvoice, manualMismatch.reference);
assert.equal((await sendCredit(manualMismatch)).reviewReason, "manual_mismatch");
const possibleDuplicate = bankCredit("CHECK-MANUAL", (await qr(manualInvoice)).description);
assert.equal((await sendCredit(possibleDuplicate)).reviewReason, "manual_unconfirmed");
assert.equal((await details(manualInvoice)).payments.length, 2);

const unresolved = await sendCredit(bankCredit("UNRESOLVED", "Unmatched statement reference"));
assert.equal(unresolved.status, "NeedsReview");
const alt = await post("/clinics", { name: "Synthetic Treasury " + nonce, address: "Fixture" });
const moved = await post("/auth/switch-clinic", { targetClinicId: alt.id }, 200);
assert.deepEqual((await api(inbox, { token: moved.accessToken })).items, []);
const resolveBody = { invoiceId: separate, reason: "Reconciled from synthetic statement" };
await api(inbox + "/" + unresolved.id + "/resolve", {
  method: "POST", token: moved.accessToken, json: resolveBody, status: 404
});
const resolved = await post(inbox + "/" + unresolved.id + "/resolve", resolveBody, 200);
assert.equal(resolved.status, "Applied");
await post(inbox + "/" + unresolved.id + "/resolve", resolveBody, 409);
assert.equal((await details(separate)).payments.length, 1);
assert.equal((await api("/admin/audit-logs?operation=bank_transfer.resolve", { token })).totalCount, 1);
assert.equal((await api("/admin/audit-logs?operation=bank_transfer.receive", { token })).totalCount, 7);
assert.ok((await list()).items.some((item) => item.id === unresolved.id && item.status === "Applied"));
console.log("VietQR reconciliation passed: wrong signature/account, idempotent retries, concurrent manual capture, branch scope, manual review and ledger audit.");
