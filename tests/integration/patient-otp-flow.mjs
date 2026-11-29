import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const api = new URL(process.env.DENTAL_SMOKE_URL ?? "");
const relay = new URL(process.env.DENTAL_OTP_TEST_RELAY_URL ?? "");
const relayToken = process.env.DENTAL_OTP_RELAY_TOKEN;
const clock = process.env.DENTAL_OTP_CLOCK_FILE;
assert.ok(["127.0.0.1", "localhost"].includes(api.hostname) && relay.hostname === "127.0.0.1",
  "Use only the isolated application and the local capture relay.");
assert.ok(relayToken?.startsWith("synthetic-"), "Set the isolated relay token.");
if (clock) assert.equal(basename(clock), "otp-clock.txt");
let elapsed = clock ? Number(await readFile(clock, "utf8")) : 0;

async function advance(seconds) {
  if (!clock) {
    console.log(`Waiting ${seconds}s for the OTP time window.`);
    await delay(seconds * 1000);
    return;
  }
  elapsed += seconds;
  await writeFile(clock + ".next", String(elapsed));
  await rename(clock + ".next", clock);
}

async function call(path, { method = "GET", data, staff, portal, status = 200 } = {}) {
  const response = await fetch(new URL("/api/v1" + path, api), {
    method,
    headers: {
      ...(staff ? { Authorization: "Bearer " + staff } : {}),
      ...(portal ? { Authorization: "Portal " + portal } : {}),
      ...(data ? { "Content-Type": "application/json" } : {})
    },
    body: data ? JSON.stringify(data) : undefined
  });
  assert.equal(response.status, status, method + " " + path);
  return await response.json().catch(() => undefined);
}

async function messages(phone) {
  const url = new URL("/deliveries", relay);
  url.searchParams.set("phone", phone);
  const result = await fetch(url, { headers: { Authorization: "Bearer " + relayToken } });
  assert.equal(result.status, 200);
  return await result.json();
}

async function delivered(phone, challenge) {
  const requestId = createHash("sha256").update(challenge).digest("hex").toUpperCase();
  for (let attempt = 0; attempt < 40; attempt++) {
    const item = (await messages(phone)).find((message) => message.requestId === requestId);
    if (item) return item.code;
    await delay(200);
  }
  assert.fail("The fixture relay did not receive the expected OTP.");
}

const otpBase = "/portal/auth/otp";
assert.deepEqual(await call(otpBase + "/config"), { enabled: true });
const staff = (await call("/auth/login", {
  method: "POST", data: { email: "admin@clinic.vn", password: "Password123!" }
})).accessToken;

const newPatient = (code, phoneNumber) => call("/patients", {
  method: "POST", staff, data: { fullName: "Synthetic OTP " + code, patientCode: code, phoneNumber }, status: 201
});
const activate = async (patient, linkOtp = true) => {
  const invite = await call("/patients/" + patient.id + "/portal-access/invite", { method: "POST", staff });
  return (await call("/portal/auth/redeem", { method: "POST", data: { code: invite.code, linkOtp } })).token;
};
const state = (patient) => call("/patients/" + patient.id + "/portal-access", { staff });
const request = (phoneNumber, status = 200) => call(otpBase + "/login/request", { method: "POST", data: { phoneNumber }, status });
const startLink = (portal, status = 200) => call(otpBase + "/link/request", { method: "POST", portal, status });
const verify = (challenge, otp, portal, status) => call(otpBase + (portal ? "/link/verify" : "/login/verify"), {
  method: "POST", portal, data: { challenge, otp }, status: status ?? (portal ? 204 : 200)
});

const number = "0910000011";
const national = "+84910000011";
const known = await newPatient("OTP-A", number);
const duplicate = await newPatient("OTP-B", number);
const unknownNumber = "0910000012";
const unknownNational = "+84910000012";
const decoy = await request(unknownNumber);
assert.match(decoy.challenge, /^[A-F0-9]{64}$/);
assert.match(decoy.message, /Nếu số điện thoại đủ điều kiện/);
assert.equal(decoy.cooldownSeconds, 60);
assert.ok((await request(unknownNumber, 429)).cooldownSeconds > 0);
await startLink(undefined, 409);
await startLink(await activate(known, false), 409);

const invitationSession = await activate(known);
const enrollment = await startLink(invitationSession);
assert.equal(enrollment.phoneMasked, "0910 *** 011");
assert.ok((await startLink(invitationSession, 429)).cooldownSeconds > 0);
const code = await delivered(national, enrollment.challenge);
await verify(enrollment.challenge, code, null, 401);
await verify(enrollment.challenge, code, invitationSession);
await verify(enrollment.challenge, code, invitationSession, 401);
assert.ok((await state(known)).otpLinked);
assert.deepEqual(await messages(unknownNational), []);

await advance(61);
const login = await request(number);
assert.equal(login.message, decoy.message);
const loginCode = await delivered(national, login.challenge);
const wrong = loginCode === "000000" ? "000001" : "000000";
await verify(login.challenge, wrong, null, 401);
const session = await verify(login.challenge, loginCode);
assert.equal((await call("/portal/me", { portal: session.token })).patientCode, "OTP-A");
await verify(login.challenge, loginCode, null, 401);
assert.equal((await call("/portal/me", { portal: invitationSession, status: 401 }))?.status, 401);

await advance(61);
const second = await activate(duplicate);
const duplicateRequest = await startLink(second);
await verify(duplicateRequest.challenge, await delivered(national, duplicateRequest.challenge), second, 409);
assert.equal((await state(duplicate)).otpLinked, false);
await advance(61);
assert.ok((await request(number, 429)).cooldownSeconds > 60);

const changePhone = (phoneNumber) => call("/patients/" + known.id, {
  method: "PUT", staff, data: { fullName: "Synthetic OTP A", patientCode: "OTP-A", phoneNumber }
});
await changePhone("+84 910 000 011");
assert.ok((await state(known)).otpLinked);
await call("/portal/me", { portal: session.token });
await changePhone("0910000099");
await changePhone(number);
assert.equal((await state(known)).otpLinked, false);
await call("/portal/me", { portal: session.token, status: 401 });

const attempts = await newPatient("OTP-C", "0910000013");
const attemptsSession = await activate(attempts);
const attemptsChallenge = await startLink(attemptsSession);
const actual = await delivered("+84910000013", attemptsChallenge.challenge);
for (let index = 0; index < 5; index++) {
  await verify(attemptsChallenge.challenge, actual === "000000" ? "000001" : "000000", attemptsSession, 401);
}
await verify(attemptsChallenge.challenge, actual, attemptsSession, 401);

const expiring = await newPatient("OTP-D", "0910000014");
const expiringSession = await activate(expiring);
const expiringChallenge = await startLink(expiringSession);
const expiringCode = await delivered("+84910000014", expiringChallenge.challenge);
await advance(301);
await verify(expiringChallenge.challenge, expiringCode, expiringSession, 401);
assert.equal((await call("/admin/audit-logs?operation=portal.otp_link", { staff })).totalCount, 1);

console.log("Patient OTP passed: local relay delivery, clinic enrollment, anonymous anti-enumeration, same-number limits, replay, cross-flow rejection, phone change, failed guesses and expiry.");
