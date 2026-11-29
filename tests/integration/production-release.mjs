import assert from "node:assert/strict";
import { nativeDicom } from "../../frontend/tests/fixtures/native-dicom.mjs";

const origin = new URL(process.env.DENTAL_RELEASE_URL ?? "");
assert.equal(origin.protocol, "https:");
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname), "Use only the isolated release fixture.");
const email = process.env.DENTAL_RELEASE_ADMIN_EMAIL;
const password = process.env.DENTAL_RELEASE_ADMIN_PASSWORD;
assert.ok(email?.endsWith("@example.test") && password, "Set the isolated bootstrap credentials.");

async function call(path, { method = "GET", status = 200, token, cookie, data, body, headers = {} } = {}) {
  const response = await fetch(new URL(path, origin), {
    method, redirect: "manual",
    headers: {
      Origin: origin.origin,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...headers
    },
    body: data ? JSON.stringify(data) : body
  });
  assert.equal(response.status, status, method + " " + path);
  return response;
}

const json = async (path, options) => (await call(path, options)).json();
const cookieValue = (response, name, path) => {
  const cookie = response.headers.getSetCookie().find((item) => item.startsWith(name + "="));
  assert.ok(cookie, "Expected a secure session cookie for " + name);
  assert.match(cookie, /;\s*secure(?:;|$)/i);
  assert.match(cookie, /;\s*httponly(?:;|$)/i);
  assert.ok(cookie.toLowerCase().includes("; path=" + path.toLowerCase()));
  return cookie.split(";")[0];
};

assert.equal((await json("/health")).status, "healthy");
await call("/health/live");
const root = await call("/", { status: 307 });
assert.equal(new URL(root.headers.get("location"), origin).href, new URL("/portal", origin).href);
const loginPage = await (await call("/portal/login")).text();
const script = loginPage.match(/<script[^>]+src="(\/_next\/static\/[^"]+\.js)"/);
assert.ok(script, "Expected the standalone Next.js bundle to expose its static JavaScript.");
assert.match((await call(script[1])).headers.get("content-type") ?? "", /javascript/i);

const loginApi = "/api/v1/auth/login";
const forgedIp = "203.0.113.123";
await call(loginApi, {
  method: "POST", status: 401, data: { email: "admin@clinic.vn", password: "Password123!" },
  headers: { "X-Forwarded-For": forgedIp }
});

const login = await call(loginApi, { method: "POST", data: { email, password, rememberMe: true } });
const staffCookie = cookieValue(login, "refreshToken", "/api/v1/auth");
const rootToken = (await login.json()).accessToken;
await call("/api/v1/patients", { token: rootToken, status: 403 });
const clinic = await json("/api/v1/clinics", {
  method: "POST", status: 201, token: rootToken, data: { name: "Release fixture clinic", address: "Isolated test" }
});

await call("/api/v1/auth/switch-clinic", {
  method: "POST", token: rootToken, data: { targetClinicId: clinic.id }
});
const refresh = await call("/api/v1/auth/refresh-token", {
  method: "POST", cookie: staffCookie, headers: { "X-Clinic-Id": clinic.id }
});
cookieValue(refresh, "refreshToken", "/api/v1/auth");
const token = (await refresh.json()).accessToken;
assert.equal((await json("/api/v1/auth/me", { token })).activeClinicId, clinic.id);
assert.equal((await json("/api/v1/patients", { token })).totalCount, 0);
const audit = await json("/api/v1/admin/audit-logs?operation=auth.login_failed", { token });
assert.ok(audit.items.some((entry) => entry.ipAddress));
assert.ok(audit.items.every((entry) => entry.ipAddress !== forgedIp), "The gateway must strip spoofed forwarding headers.");

const patient = await json("/api/v1/patients", {
  method: "POST", token, status: 201,
  data: { fullName: "Release fixture patient", patientCode: "RELEASE-ONLY" }
});
const patientPath = "/api/v1/patients/" + patient.id;
const dicom = nativeDicom();
const form = new FormData();
form.set("file", new Blob([dicom], { type: "application/dicom" }), "release-fixture.dcm");
form.set("title", "Release fixture X-ray");
form.set("type", "xray");
const image = await json(patientPath + "/images", { method: "POST", status: 201, token, body: form });
const imagePath = patientPath + "/images/" + image.id + "/content";
await call(imagePath, { status: 401 });
const file = await call(imagePath, { token });
assert.equal(file.headers.get("content-type"), "application/dicom");
assert.deepEqual(Buffer.from(await file.arrayBuffer()), dicom);

const invite = await json(patientPath + "/portal-access/invite", { method: "POST", token });
const denied = await call("/portal/dashboard", { status: 307 });
assert.equal(new URL(denied.headers.get("location"), origin).href, new URL("/portal/login", origin).href);
await call("/api/portal/session", {
  method: "POST", status: 403, data: { code: invite.code }, headers: { Origin: "https://other.example.test" }
});
const activation = await call("/api/portal/session", { method: "POST", status: 204, data: { code: invite.code } });
const patientCookie = cookieValue(activation, "dental_patient_session", "/");
await call("/portal/dashboard", { cookie: patientCookie });
assert.equal((await json("/api/portal/me", { cookie: patientCookie })).patientCode, "RELEASE-ONLY");
await call("/api/portal/me", { status: 401, cookie: staffCookie });
await call("/api/portal/session", { method: "DELETE", status: 204, cookie: patientCookie });
await call("/api/portal/me", { status: 401, cookie: patientCookie });
assert.equal((await json("/api/portal/google")).enabled, false);
assert.equal((await json("/api/portal/otp")).enabled, false);
await call("/api/v1/integrations/bank-transfers/unconfigured", { method: "POST", status: 503 });

console.log("HTTPS release passed: proxy routes, static assets, secure sessions, protected DICOM storage, origin checks, trusted forwarding, and disabled live integrations.");
