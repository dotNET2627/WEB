import assert from "node:assert/strict";

const origin = new URL(process.env.DENTAL_SMOKE_URL ?? "");
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname),
  "Use an isolated local API.");

async function api(path, { method = "GET", token, payload, status = 200 } = {}) {
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(payload ? { "Content-Type": "application/json" } : {})
    },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const body = await response.json().catch(() => undefined);
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(body)}`);
  return body;
}

const login = async (email) => (await api("/auth/login", {
  method: "POST",
  payload: { email, password: "Password123!" }
})).accessToken;

let token = await login("admin@clinic.vn");
const me = await api("/auth/me", { token });

const clinics = await api("/clinics?page=1&pageSize=10", { token });
const clinicA = clinics.items.find((clinic) => clinic.id === me.activeClinicId);
assert.ok(clinicA, "Active clinic must be in the clinic list.");
let clinicB = clinics.items.find((clinic) => clinic.id !== clinicA.id);
if (!clinicB) {
  clinicB = await api("/clinics", {
    method: "POST", token, status: 201,
    payload: { name: `Chi nhánh E2E ${Date.now()}`, address: "E2E" }
  });
}

// Số điện thoại mới mỗi lần chạy để test không phụ thuộc dữ liệu cũ.
const phone = `09${String(Date.now()).slice(-8)}`;
const dob = "1990-01-01";
const fullName = "Nguyễn Văn E2E";

const first = await api("/patients", {
  method: "POST", token, status: 201,
  payload: { fullName, phoneNumber: phone, dateOfBirth: dob }
});

const created = await api(`/patients/${first.id}`, { token });
assert.match(created.patientCode ?? "", /^BN-\d{6}$/);
assert.equal(created.verificationStatus, "Verified");
assert.equal(created.source, "Staff");
assert.equal(created.clinics.length, 1);
assert.equal(created.clinics[0].clinicId, clinicA.id);

// Chuyển sang chi nhánh B, tạo cùng người.
token = (await api("/auth/switch-clinic", {
  method: "POST", token, payload: { targetClinicId: clinicB.id }
})).accessToken;

const second = await api("/patients", {
  method: "POST", token, status: 201,
  payload: { fullName, phoneNumber: phone, dateOfBirth: dob }
});
assert.equal(second.id, first.id);

const inB = await api(`/patients/${first.id}`, { token });
assert.equal(inB.clinics.length, 2);
assert.equal(inB.patientCode, created.patientCode);
assert.ok(inB.clinics.some((clinic) => clinic.clinicId === clinicA.id));
assert.ok(inB.clinics.some((clinic) => clinic.clinicId === clinicB.id));

// Xác minh idempotent.
const verified = await api(`/patients/${first.id}/verify`, { method: "POST", token });
assert.equal(verified.patientCode, created.patientCode);
assert.equal(verified.verificationStatus, "Verified");

// Chi nhánh C không có membership → 404.
const clinicC = await api("/clinics", {
  method: "POST", token, status: 201,
  payload: { name: `Chi nhánh E2E C ${Date.now()}`, address: "E2E" }
});
token = (await api("/auth/switch-clinic", {
  method: "POST", token, payload: { targetClinicId: clinicC.id }
})).accessToken;
await api(`/patients/${first.id}`, { token, status: 404 });

console.log(`global-patient-flow: OK (patient ${first.id}, code ${created.patientCode})`);
