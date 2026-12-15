import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const origin = new URL(process.env.DENTAL_SMOKE_URL ?? "");
assert.ok(["127.0.0.1", "localhost"].includes(origin.hostname), "Use an isolated local API.");

async function api(path, { method = "GET", token, portalToken, payload, status = 200, cookie, adminPassword, selectedClinic } = {}) {
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(portalToken ? { Authorization: `Portal ${portalToken}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(adminPassword ? { "X-Admin-Password": adminPassword } : {}),
      ...(selectedClinic ? { "X-Clinic-Id": selectedClinic } : {}),
      ...(payload ? { "Content-Type": "application/json" } : {})
    },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const body = await response.json().catch(() => undefined);
  if (status !== null)
    assert.equal(response.status, status, `${method} ${path}: ${path.includes("/auth/redeem") || path.endsWith("/invite") ? "" : JSON.stringify(body)}`);

  return { body, response };
}

async function login(email) {
  return (await api("/auth/login", {
    method: "POST", payload: { email, password: "Password123!" }
  })).body;
}

const readiness = await fetch(new URL("/health", origin));
assert.equal(readiness.status, 200);
assert.equal((await readiness.json()).status, "healthy");
assert.equal((await fetch(new URL("/health/live", origin))).status, 200);

await api("/patients", { status: 401 });
const adminLogin = await api("/auth/login", {
  method: "POST", payload: { email: "admin@clinic.vn", password: "Password123!" }
});
const admin = adminLogin.body;
const receptionist = await login("letan@clinic.vn");
const token = admin.accessToken;
const clerkToken = receptionist.accessToken;
const clinicId = admin.user.activeClinicId;
const nonce = randomUUID().slice(0, 8);
const post = (path, payload, status = 201) => api(path, { method: "POST", token, payload, status });

const patientFixture = { fullName: `Integration ${nonce}`, patientCode: `QA-${nonce}` };
const patient = (await post("/patients", patientFixture)).body;
const patientPath = `/patients/${patient.id}`;
assert.equal((await api(patientPath + "/appointments", { token })).body.totalCount, 0);

const doctors = (await api(`/doctors?clinicId=${clinicId}`, { token })).body.items;
const doctor = doctors.find((item) => item.email === "bs.hoangnam@clinic.vn");
const otherDoctor = doctors.find((item) => item.id !== doctor?.id);
assert.ok(doctor);
assert.ok(otherDoctor);
const doctorToken = (await login(doctor.email)).accessToken;
const otherDoctorSession = await login(otherDoctor.email);
const otherDoctorToken = otherDoctorSession.accessToken;
const clinicDate = (time) => new Date(time.getTime() + 7 * 3600000).toISOString().slice(0, 10);
const tomorrow = clinicDate(new Date(Date.now() + 86400000));
const starts = (time) => `${tomorrow}T${time}:00+07:00`;
const scheduleDay = new Date(`${tomorrow}T12:00:00Z`).getUTCDay() + 1;
await api(`/doctors/${doctor.id}/schedules`, {
  method: "PUT", token,
  payload: { schedules: [{ clinicId, dayOfWeek: scheduleDay, startTime: "19:00", endTime: "20:00" }] }
});

const service = await post("/services", { code: `QA-${nonce}`, name: "Synthetic test service", unitPrice: 100000 });
const booking = {
  patientId: patient.id, doctorId: doctor.id,
  startsAt: starts("19:45"), endsAt: starts("19:50"),
  plannedServices: [{ serviceId: service.body.data, serviceName: "Synthetic test service", unitPrice: 100000 }]
};
const outsideSchedule = await post("/appointments", { ...booking, endsAt: starts("20:01") }, 400);
assert.match(outsideSchedule.body.detail, /ca trực/);
const requests = await Promise.all(Array.from({ length: 8 }, () => post("/appointments", booking, null)));
const accepted = requests.filter((result) => result.response.status === 201);
assert.equal(accepted.length, 1);
assert.equal(requests.filter((result) => result.response.status === 409).length, 7);
const appointmentId = accepted[0].body.id;
const appointmentPath = `/appointments/${appointmentId}`;

await api(appointmentPath + "/confirm", { method: "POST", token: clerkToken, status: 204 });
const clerkReschedule = { ...booking, startsAt: starts("19:50"), endsAt: starts("19:55") };
await api(appointmentPath, { method: "PUT", token: clerkToken, payload: clerkReschedule, status: 204 });
const afterClerkReschedule = (await api(appointmentPath, { token: clerkToken })).body;
assert.equal(Date.parse(afterClerkReschedule.startsAt), Date.parse(clerkReschedule.startsAt));
assert.equal(Date.parse(afterClerkReschedule.endsAt), Date.parse(clerkReschedule.endsAt));
const doctorReschedule = { ...booking, startsAt: starts("19:45"), endsAt: starts("19:50") };
await api(appointmentPath, { method: "PUT", token: doctorToken, payload: doctorReschedule, status: 204 });
const afterDoctorReschedule = (await api(appointmentPath, { token: doctorToken })).body;
assert.equal(Date.parse(afterDoctorReschedule.startsAt), Date.parse(doctorReschedule.startsAt));
assert.equal(Date.parse(afterDoctorReschedule.endsAt), Date.parse(doctorReschedule.endsAt));
await api(appointmentPath + "/check-in", { method: "PATCH", token: doctorToken, status: 403 });
await api(appointmentPath + "/check-in", { method: "PATCH", token: clerkToken, status: 204 });
const workspace = "/appointments/doctor-workspace";
const examPath = workspace + "/" + appointmentId;
await api(workspace, { token: clerkToken, status: 403 });
const doctorQueue = (await api(workspace + "?date=" + tomorrow, { token: doctorToken })).body;
assert.ok(doctorQueue.some((item) => item.id === appointmentId && item.status === "CheckedIn"));
const otherQueue = (await api(workspace + "?date=" + tomorrow, { token: otherDoctorToken })).body;
assert.ok(otherQueue.every((item) => item.id !== appointmentId));
await api(examPath + "/start-exam", { method: "PATCH", token: otherDoctorToken, status: 404 });
const examStarts = await Promise.all(Array.from({ length: 2 }, () => api(examPath + "/start-exam", {
  method: "PATCH", token: doctorToken, status: null
})));
assert.deepEqual(examStarts.map((item) => item.response.status).sort(), [204, 422]);
await api(examPath + "/complete", { method: "PATCH", token: doctorToken, status: 204 });

const history = (await api(patientPath + "/appointments?pageSize=1", { token: clerkToken })).body;
assert.equal(history.totalCount, 1);
assert.equal(history.items[0].id, appointmentId);
assert.equal(history.items[0].status, "Completed");
assert.ok(history.items[0].doctorName);
assert.equal(history.items[0].plannedServices[0].serviceName, "Synthetic test service");

const anotherClinic = (await post("/clinics", { name: `Clinic ${nonce}`, address: "Integration fixture" })).body;
await api("/auth/switch-clinic", {
  method: "POST", token: clerkToken, payload: { targetClinicId: anotherClinic.id }, status: 403
});
await api("/patients/00000000-0000-0000-0000-000000000001/appointments", { token, status: 404 });

const prescriptions = patientPath + "/prescriptions";
const rxAction = (path, action, actor, status = 204) => api(path + "/" + action, { method: "POST", token: actor, status });
const draft = {
  appointmentId,
  diagnosis: "Synthetic test diagnosis",
  lines: [{ name: "Synthetic external medicine", unit: "box", dosage: "Synthetic dose entry", quantity: 1 }]
};
const clerkPrescriptions = (await api(prescriptions, { token: clerkToken })).body;
assert.equal(clerkPrescriptions.canPrescribe, false);
assert.equal(clerkPrescriptions.totalCount, 0);
await api(prescriptions, { method: "POST", token: otherDoctorToken, payload: draft, status: 404 });
const externalId = (await api(prescriptions, { method: "POST", token: doctorToken, payload: draft, status: 201 })).body.id;
const externalRx = prescriptions + "/" + externalId;
assert.equal((await api(prescriptions, { token: doctorToken })).body.canPrescribe, true);
assert.equal((await api(prescriptions, { token: otherDoctorToken })).body.totalCount, 0);
await api(externalRx, { token, status: 404 });
await rxAction(externalRx, "issue", token, 403);
await rxAction(externalRx, "issue", clerkToken, 403);
await rxAction(externalRx, "issue", otherDoctorToken, 404);
await rxAction(externalRx, "issue", doctorToken);
assert.equal((await api(externalRx, { token })).body.appointmentId, appointmentId);
await api(externalRx, { method: "PUT", token: doctorToken, payload: draft, status: 409 });
await rxAction(externalRx, "dispense", token, 400);
assert.equal((await api(externalRx, { token })).body.status, "Issued");
await rxAction(externalRx, "cancel", doctorToken);
assert.equal((await api(externalRx, { token })).body.status, "Cancelled");

const inventoryItem = async (suffix) => (await post("/inventory/items", {
  code: `QA-${suffix}-${nonce}`, name: `Synthetic stock medicine ${suffix}`,
  category: "Thuốc", unit: "box", minimumStock: 1
})).body.id;
const medicineA = await inventoryItem("A");
const medicineB = await inventoryItem("B");
const receive = (inventoryItemId, batchNumber, days, quantity) => post("/inventory/batches", {
  inventoryItemId, batchNumber, expirationDate: clinicDate(new Date(Date.now() + days * 86400000)),
  quantity, unitCost: 500
});
await receive(medicineA, "LATER", 50, 5);
await receive(medicineA, "FIRST", 20, 2);
await api("/inventory/consume", {
  method: "POST", token, status: 400,
  payload: { inventoryItemId: medicineA, quantity: 1, transactionType: "PrescriptionDispense" }
});

const catalog = (await api(`/prescriptions/catalog?search=${nonce}`, { token: doctorToken })).body;
assert.deepEqual(new Set(catalog.map((item) => item.id)), new Set([medicineA, medicineB]));
const stockLine = (inventoryItemId, quantity) => ({ inventoryItemId, quantity, dosage: "Synthetic dose entry" });
const stockDraft = { ...draft, lines: [stockLine(medicineA, 3), stockLine(medicineB, 2)] };
const rxId = (await api(prescriptions, { method: "POST", token: doctorToken, payload: stockDraft, status: 201 })).body.id;
const rxPath = prescriptions + "/" + rxId;
await api(rxPath, { method: "PUT", token: doctorToken, payload: { ...stockDraft, notes: "Synthetic updated notes" }, status: 204 });
await rxAction(rxPath, "dispense", token, 404);
await rxAction(rxPath, "issue", doctorToken);
await rxAction(rxPath, "dispense", doctorToken, 403);

const batchQuantities = async (item) => (await api(`/inventory/items/${item}/batches`, { token })).body.map((batch) => batch.quantityOnHand);
const ledger = async () => (await api("/inventory/transactions?type=PrescriptionDispense", { token })).body;
await rxAction(rxPath, "dispense", token, 409);
assert.deepEqual(await batchQuantities(medicineA), [2, 5]);
assert.equal((await ledger()).length, 0);
assert.equal((await api(rxPath, { token })).body.status, "Issued");

await receive(medicineB, "BATCH-B", 25, 4);
await Promise.all(Array.from({ length: 3 }, () => rxAction(rxPath, "dispense", token)));
const dispensed = (await api(rxPath, { token: otherDoctorToken })).body;
assert.equal(dispensed.status, "Dispensed");
assert.equal(dispensed.lines[0].name, "Synthetic stock medicine A");
assert.ok(dispensed.issuedAt && dispensed.dispensedAt);
assert.deepEqual(await batchQuantities(medicineA), [0, 4]);
assert.deepEqual(await batchQuantities(medicineB), [2]);
const stockEntries = (await ledger()).filter((item) => item.referenceCode === dispensed.code);
assert.deepEqual(stockEntries.map((item) => item.batchNumber).sort(), ["BATCH-B", "FIRST", "LATER"]);
assert.equal(stockEntries.reduce((sum, item) => sum + Math.abs(item.quantity), 0), 5);
await rxAction(rxPath, "cancel", doctorToken, 409);
await api(`/patients/${randomUUID()}/prescriptions/${rxId}`, { token, status: 404 });

await api("/admin/users", { token: clerkToken, status: 403 });
const adminWrite = (path, method, payload, status, adminPassword = "Password123!") =>
  api("/admin" + path, { method, token, payload, status, adminPassword });
const roleDraft = { name: `qa-${nonce}`, permissions: ["patients.read", "clinics.read"], reason: "Test staff role creation" };
await adminWrite("/roles", "POST", roleDraft, 403, "incorrect");
await adminWrite("/roles", "POST", { ...roleDraft, permissions: ["unknown.permission"] }, 400);
const staffRole = (await adminWrite("/roles", "POST", roleDraft, 201)).body;
const roles = (await api("/admin/roles", { token })).body.roles;
const root = roles.find((role) => role.name === "SuperAdmin");
assert.ok(root.isSystem);
await adminWrite(`/roles/${root.id}/permissions`, "PUT", { permissions: [], reason: "Test protected role" }, 403);
const staffDraft = {
  email: `qa-${nonce}@example.test`, fullName: "Synthetic staff member", password: "Integration-only-password!",
  assignments: [{ roleId: staffRole.id, clinicId }], defaultClinicId: clinicId, reason: "Test account creation"
};
await adminWrite("/users", "POST", { ...staffDraft, assignments: [{ roleId: root.id, clinicId }] }, 400);
const staff = (await adminWrite("/users", "POST", staffDraft, 201)).body;
await adminWrite("/users", "POST", staffDraft, 409);
const listedStaff = (await api(`/admin/users?search=${nonce}&clinicId=${clinicId}&roleId=${staffRole.id}&isActive=true`, { token })).body;
assert.equal(listedStaff.totalCount, 1);
assert.equal(listedStaff.items[0].id, staff.id);
assert.ok(!JSON.stringify(listedStaff).includes("password"));
const staffSession = await api("/auth/login", { method: "POST", payload: { email: staffDraft.email, password: staffDraft.password } });
const sessionCookie = (result) => result.response.headers.getSetCookie().find((value) => value.startsWith("refreshToken=")).split(";")[0];
const firstStaffToken = staffSession.body.accessToken;
await api("/patients", { token: firstStaffToken });
await api("/admin/users", { token: firstStaffToken, status: 403 });
await api(appointmentPath, { method: "PUT", token: firstStaffToken, payload: booking, status: 403 });
await api(prescriptions, { token: firstStaffToken, status: 403 });
await adminWrite(`/roles/${staffRole.id}/permissions`, "PUT", { permissions: ["clinics.read"], reason: "Test revocation of read access" }, 204);
await api("/patients", { token: firstStaffToken, status: 401 });
const refreshed = await api("/auth/refresh-token", { method: "POST", cookie: sessionCookie(staffSession) });
await api("/patients", { token: refreshed.body.accessToken, status: 403 });

await adminWrite(`/users/${staff.id}/assignments`, "PUT", {
  defaultClinicId: anotherClinic.id, assignments: [{ roleId: staffRole.id, clinicId: anotherClinic.id }], reason: "Test branch reassignment"
}, 204);
await api("/clinics", { token: refreshed.body.accessToken, status: 401 });
const reassigned = await api("/auth/refresh-token", { method: "POST", cookie: sessionCookie(refreshed) });
assert.equal((await api("/auth/me", { token: reassigned.body.accessToken })).body.activeClinicId, anotherClinic.id);
await adminWrite(`/users/${staff.id}/toggle-status`, "PATCH", { isActive: false, reason: "Test immediate suspension" }, 204);
await api("/clinics", { token: reassigned.body.accessToken, status: 401 });
await adminWrite(`/users/${staff.id}/toggle-status`, "PATCH", { isActive: true, reason: "Test reactivation" }, 204);
await api("/clinics", { token: reassigned.body.accessToken, status: 401 });
await api("/auth/refresh-token", { method: "POST", cookie: sessionCookie(reassigned), status: 401 });

await api("/admin/audit-logs", { token: clerkToken, status: 403 });
const logs = (await api(`/admin/audit-logs?actorId=${admin.user.id}&pageSize=20`, { token })).body;
const staffLogs = logs.items.filter((item) => item.entityId === staff.id);
assert.deepEqual(new Set(staffLogs.map((item) => item.operation)), new Set(["staff.create", "staff.assignments", "staff.deactivate", "staff.activate"]));
assert.ok(staffLogs.every((item) => item.ipAddress && item.reason && item.after));
assert.ok(!JSON.stringify(logs).includes(staffDraft.password));
const auditFilter = (await api("/admin/audit-logs?operation=role.permissions", { token })).body;
assert.equal(auditFilter.items.find((item) => item.entityId === staffRole.id)?.after, '["clinics.read"]');
const passwordRequest = { method: "POST", token: otherDoctorToken };
await api("/auth/change-password", {
  ...passwordRequest, status: 403, payload: { currentPassword: "incorrect", newPassword: "Integration-doctor-password!" }
});
await api("/auth/change-password", {
  ...passwordRequest, status: 204, payload: { currentPassword: "Password123!", newPassword: "Integration-doctor-password!" }
});
await api("/auth/me", { token: otherDoctorToken, status: 401 });
const passwordEvents = (await api(`/admin/audit-logs?actorId=${otherDoctorSession.user.id}&operation=staff.change_password`, { token })).body;
assert.equal(passwordEvents.totalCount, 1);
assert.equal(passwordEvents.items[0].before, null);
assert.equal(passwordEvents.items[0].after, null);

const planPayload = { name: "Synthetic treatment plan", estimatedCost: 100000, startDate: starts("19:45"), doctorId: doctor.id };
const planId = (await post(patientPath + "/treatment-plans", planPayload)).body.data;
const planPath = patientPath + "/treatment-plans/" + planId;
const edited = await api(planPath, {
  method: "PUT", token, payload: { ...planPayload, estimatedCost: 135000, endDate: planPayload.startDate }
});
assert.equal(edited.body.estimatedCost, 135000);
await api(planPath + "/status", { method: "PATCH", token, payload: { status: "Paused" } });
assert.equal((await api(patientPath + "/treatment-plans", { token })).body[0].status, "Paused");

const promoCode = `QA-${nonce}`.toUpperCase();
const promoId = (await post("/promotions", {
  code: promoCode, title: "Test promotion", discountType: 1, discountValue: 10,
  startDate: new Date(Date.now() - 3600000).toISOString(),
  usageLimit: 1, scope: 2, applicableServiceIds: [service.body.data]
})).body.data;
const promoInvoice = {
  patientId: patient.id, promoCode,
  lines: [
    { description: "Eligible service", quantity: 1, unitPrice: 100000, serviceId: service.body.data },
    { description: "Manual service", quantity: 1, unitPrice: 300000 }
  ]
};
await post("/invoices", { ...promoInvoice, discountAmount: 1000 }, 400);
const repeatedPromo = await Promise.all(Array.from({ length: 2 }, () => post("/invoices", promoInvoice, null)));
assert.deepEqual(repeatedPromo.map((item) => item.response.status).sort(), [201, 400]);
const discountedId = repeatedPromo.find((item) => item.response.status === 201).body.id;
const discounted = (await api(`/invoices/${discountedId}`, { token })).body;
assert.equal(discounted.appliedPromoCode, promoCode);
assert.equal(discounted.discountValue, 10000);
assert.equal(discounted.totalAmount, 390000);
assert.equal((await api(`/promotions/${promoId}`, { token })).body.data.usedCount, 1);

const shift = (await post("/cashier-shifts/open", { openingCash: 100000 })).body;
const invoice = (await post("/invoices", {
  patientId: patient.id, appointmentId,
  lines: [{ description: "Synthetic test service", quantity: 1, unitPrice: 100000 }]
})).body;
const invoicePath = `/invoices/${invoice.id}`;
await post(invoicePath + "/payments", { amount: 60000, method: "Cash" }, 204);
const claim = (await post("/insurance-claims", {
  patientId: patient.id, invoiceId: invoice.id, appointmentId, insuranceType: "SocialHealth",
  providerName: "Integration insurer", cardNumber: "QA0000000001", coverageRate: 40,
  items: [{ description: "Synthetic test service", quantity: 1, unitPrice: 100000 }]
})).body;
await api(`/insurance-claims/${claim.id}/status`, {
  method: "PATCH", token, payload: { action: "Approve", approvedAmount: 40000 }, status: 204
});
await api(`/insurance-claims/${claim.id}/status`, {
  method: "PATCH", token, payload: { action: "Paid", reference: `QA-${nonce}` }, status: 204
});
assert.equal((await api(invoicePath, { token })).body.status, "Paid");
const date = clinicDate(new Date());
const from = new Date(`${date}T00:00:00+07:00`).toISOString();
const to = new Date(`${date}T23:59:59.999+07:00`).toISOString();
const report = (await api(`/reports/financial?from=${from}&to=${to}&patientId=${patient.id}`, { token })).body;
assert.equal(report.cashCollected, 60000);
assert.equal(report.insuranceCollected, 40000);
await post(`/cashier-shifts/${shift.id}/close`, { actualCash: 160000, actualTransfer: 0, actualCard: 0 }, 204);

await api("/reports/overview", { token: clerkToken, status: 403 });
await api("/admin/dashboard/summary", { token: clerkToken, status: 403 });
const daily = (await api(`/reports/overview?date=${date}`, { token })).body;
assert.deepEqual(daily.branches.map((branch) => branch.clinicId), [clinicId]);
assert.equal(daily.branches[0].totalCollected, report.totalCollected);
assert.equal(daily.branches[0].outstandingAmount, discounted.totalAmount);
assert.equal(daily.branches[0].expiringBatches, 1);
const allBranches = (await api(`/admin/dashboard/summary?date=${tomorrow}`, { token })).body.branches;
assert.equal(allBranches.find((branch) => branch.clinicId === clinicId).appointments.Completed, 1);
assert.equal(allBranches.find((branch) => branch.clinicId === anotherClinic.id).appointments.Completed, 0);
const filtered = (await api(`/admin/dashboard/summary?clinicId=${anotherClinic.id}&date=${tomorrow}`, { token })).body;
assert.deepEqual(filtered.branches.map((branch) => branch.clinicId), [anotherClinic.id]);
assert.equal(filtered.branches[0].totalCollected, 0);

const paidInvoice = (await api(invoicePath, { token })).body;
const originalCash = paidInvoice.payments.find((payment) => payment.method === "Cash");
const insurancePayment = paidInvoice.payments.find((payment) => payment.method === "Insurance");
assert.ok(originalCash?.id && insurancePayment?.id);
const cashRefundPath = invoicePath + `/payments/${originalCash.id}/refund`;
const cashRefund = { requestId: randomUUID(), amount: 20000, reason: "Synthetic cash refund" };
await api(cashRefundPath, { method: "POST", token: clerkToken, payload: cashRefund, status: 403 });
await api(invoicePath + `/payments/${insurancePayment.id}/refund`, { method: "POST", token, payload: cashRefund, status: 400 });
const transferInvoice = (await post("/invoices", {
  patientId: patient.id, lines: [{ description: "Synthetic transfer-only invoice", quantity: 1, unitPrice: 50000 }]
})).body;
await post(`/invoices/${transferInvoice.id}/payments`, { method: "Transfer", amount: 50000, reference: "QA-ORIGINAL" }, 204);
const transferOriginal = (await api(`/invoices/${transferInvoice.id}`, { token })).body.payments[0];
const transferRefundPath = `/invoices/${transferInvoice.id}/payments/${transferOriginal.id}/refund`;
const refundShift = (await post("/cashier-shifts/open", { openingCash: 50000 })).body;
const refunds = await Promise.all(Array.from({ length: 3 }, () => post(cashRefundPath, cashRefund, 200)));
assert.ok(refunds.every((result) => result.body.id === cashRefund.requestId));
await post(cashRefundPath, { ...cashRefund, amount: 1000 }, 409);
await post(cashRefundPath, { ...cashRefund, requestId: randomUUID(), amount: 40001 }, 409);
const partiallyRefunded = (await api(invoicePath, { token })).body;
assert.equal(partiallyRefunded.status, "PartiallyPaid");
assert.equal(partiallyRefunded.paidAmount, 80000);
assert.equal(partiallyRefunded.outstandingAmount, 20000);
assert.equal(partiallyRefunded.payments.find((item) => item.id === cashRefund.requestId).refundedPaymentId, originalCash.id);
assert.equal(partiallyRefunded.payments.find((item) => item.id === cashRefund.requestId).refundedBy, admin.user.id);
assert.equal(partiallyRefunded.payments.length, paidInvoice.payments.length + 1);
const transferRefund = { requestId: randomUUID(), amount: 5000, reason: "Synthetic transfer refund" };
await post(transferRefundPath, transferRefund, 400);
await post(transferRefundPath, { ...transferRefund, reference: "QA-RETURN" }, 200);
await post(transferRefundPath, { ...transferRefund, requestId: randomUUID(), reference: "qa-return" }, 409);
const refundReport = (await api(`/reports/financial?from=${from}&to=${to}&patientId=${patient.id}`, { token })).body;
assert.equal(refundReport.totalRefunded, 25000);
assert.equal(refundReport.totalCollected, 125000);
assert.deepEqual(refundReport.transactions.filter((row) => row.refundedPaymentId).map((row) => row.amount).sort((a,b) => a - b), [-20000, -5000]);
const activeRefundShift = (await api("/cashier-shifts/current", { token })).body;
assert.equal(activeRefundShift.systemCashAmount, -20000);
assert.equal(activeRefundShift.systemTransferAmount, -5000);
assert.equal(activeRefundShift.expectedTotalCash, 30000);
await post(`/cashier-shifts/${refundShift.id}/close`, { actualCash: 30000, actualTransfer: -5000, actualCard: 0 }, 204);
const postedRefundShift = (await api("/cashier-shifts", { token })).body.find((row) => row.id === refundShift.id);
assert.equal(postedRefundShift.systemTotalAmount, -25000);
assert.equal(postedRefundShift.cashDifference, 0);
const refundLog = (await api("/admin/audit-logs?operation=invoice.refund", { token })).body;
assert.equal(refundLog.totalCount, 2);
const transferInbox = (await api("/invoices/bank-transfers", { token })).body;
if (!transferInbox.enabled) {
  assert.deepEqual(transferInbox.items, []);
  await api("/integrations/bank-transfers/unconfigured", { method: "POST", status: 503 });
}

const stockRoot = "/inventory/documents";
const stockSource = await inventoryItem("MOVE");
const supplierPayload = { name: `Test supplier ${nonce}`, email: "test@example.test", isActive: true };
await api("/inventory/suppliers", { token: clerkToken, status: 403 });
const supplier = (await post("/inventory/suppliers", supplierPayload)).body;
await post("/inventory/suppliers", { ...supplierPayload, name: supplierPayload.name.toUpperCase() }, 409);
const supplierPage = (await api(`/inventory/suppliers?search=${nonce}&activeOnly=true`, { token })).body;
assert.equal(supplierPage.totalCount, 1);
assert.equal(supplierPage.items[0].id, supplier.id);
const destinationToken = (await api("/auth/switch-clinic", {
  method: "POST", token, payload: { targetClinicId: anotherClinic.id }
})).body.accessToken;
assert.ok(destinationToken);
await api(cashRefundPath, { method: "POST", token: destinationToken, payload: cashRefund, status: 404 });
await api(appointmentPath, { token: destinationToken, status: 404 });
await api(appointmentPath, { method: "PUT", token: destinationToken, payload: booking, status: 404 });
const targetRefreshed = (await api("/auth/refresh-token", {
  method: "POST", cookie: sessionCookie(adminLogin), selectedClinic: anotherClinic.id
})).body;
assert.equal((await api("/auth/me", { token: targetRefreshed.accessToken })).body.activeClinicId, anotherClinic.id);
await api(`/inventory/suppliers/${supplier.id}`, { token: destinationToken, status: 404 });
assert.ok((await api(stockRoot + "/transfer-destinations", { token })).body.some((item) => item.id === anotherClinic.id));
const issueStock = (path, payload, status = 201, actor = token) => api(stockRoot + path, { method: "POST", token: actor, payload, status });
const stockReceipt = {
  requestId: randomUUID(), supplierId: supplier.id, externalReference: "QA-RECEIPT", note: "Fixture stock",
  lines: [
    { itemId: stockSource, batchNumber: "MOVE-FIRST", expirationDate: clinicDate(new Date(Date.now() + 8 * 86400000)), quantity: 2, unitCost: 650 },
    { itemId: stockSource, batchNumber: "MOVE-LATER", expirationDate: clinicDate(new Date(Date.now() + 40 * 86400000)), quantity: 5, unitCost: 750 }
  ]
};
await issueStock("/receipts", {
  ...stockReceipt, requestId: randomUUID(), lines: [stockReceipt.lines[0], { ...stockReceipt.lines[1], itemId: randomUUID() }]
}, 404);
assert.deepEqual(await batchQuantities(stockSource), []);
const receipts = await Promise.all(Array.from({ length: 3 }, () => issueStock("/receipts", stockReceipt)));
const postedReceipt = receipts[0].body;
assert.ok(receipts.every((item) => item.body.id === postedReceipt.id));
assert.equal(postedReceipt.kind, "Receipt");
assert.equal(postedReceipt.status, "Posted");
assert.equal(postedReceipt.supplierName, supplier.name);
assert.deepEqual(await batchQuantities(stockSource), [2, 5]);
await issueStock("/receipts", { ...stockReceipt, note: "different request" }, 409);
await api(stockRoot + "/" + postedReceipt.id, { token: destinationToken, status: 404 });
await api("/inventory/suppliers/" + supplier.id, {
  method: "PUT", token, payload: { ...supplierPayload, name: "Renamed supplier", isActive: false }
});
assert.equal((await api(stockRoot + "/" + postedReceipt.id, { token })).body.supplierName, supplier.name);
await issueStock("/receipts", { ...stockReceipt, requestId: randomUUID() }, 404);

const [nearLot, farLot] = postedReceipt.lines;
const countPayload = {
  requestId: randomUUID(), note: "Physical count test",
  lines: [{ batchId: nearLot.batchId, expectedQuantity: 2, countedQuantity: 3 },
    { batchId: farLot.batchId, expectedQuantity: 5, countedQuantity: 4 }]
};
await issueStock("/counts", {
  ...countPayload, requestId: randomUUID(), lines: [countPayload.lines[0], { ...countPayload.lines[1], expectedQuantity: 6 }]
}, 409);
assert.deepEqual(await batchQuantities(stockSource), [2, 5]);
const postedCount = (await issueStock("/counts", countPayload)).body;
await issueStock("/counts", countPayload);
assert.equal(postedCount.lines[0].previousQuantity, 2);
assert.deepEqual(await batchQuantities(stockSource), [3, 4]);
const stockLog = async (actor, item, code) => (await api(`/inventory/transactions?itemId=${item}`, { token: actor }))
  .body.filter((entry) => entry.referenceCode === code);
assert.deepEqual((await stockLog(token, stockSource, postedCount.number)).map((row) => row.type).sort(), ["CountDecrease", "CountIncrease"]);

const destinationItem = (await api("/inventory/items", {
  method: "POST", token: destinationToken, status: 201,
  payload: { code: `QA-MOVE-${nonce}`, name: "Destination stock fixture", category: "Thuốc", unit: "box", minimumStock: 0 }
})).body.id;
const movement = { requestId: randomUUID(), destinationClinicId: anotherClinic.id, note: "Transfer fixture", lines: [{ itemId: stockSource, quantity: 4 }] };
await issueStock("/transfers", { ...movement, requestId: randomUUID(), lines: [...movement.lines, { itemId: medicineA, quantity: 1 }] }, 409);
assert.deepEqual(await batchQuantities(stockSource), [3, 4]);
const shipped = (await issueStock("/transfers", movement)).body;
assert.equal(shipped.status, "InTransit");
assert.deepEqual(shipped.lines.map((line) => [line.batchNumber, line.quantity]), [["MOVE-FIRST", 3], ["MOVE-LATER", 1]]);
assert.deepEqual(await batchQuantities(stockSource), [0, 3]);
const destinationBatches = async () => (await api(`/inventory/items/${destinationItem}/batches`, { token: destinationToken })).body;
assert.equal((await destinationBatches()).length, 0);
await issueStock("/" + shipped.id + "/receive", { reason: "" }, 404);
const received = (await Promise.all(Array.from({ length: 3 }, () =>
  issueStock("/" + shipped.id + "/receive", { reason: "Receipt confirmed" }, 200, destinationToken))))[0].body;
assert.equal(received.status, "Received");
assert.ok(received.lines.every((line) => line.destinationBatchId));
assert.deepEqual((await destinationBatches()).map((batch) => [batch.batchNumber, batch.quantityOnHand, batch.unitCost]),
  [["MOVE-FIRST", 3, 650], ["MOVE-LATER", 1, 750]]);
assert.equal((await stockLog(destinationToken, destinationItem, shipped.number)).length, 2);
await issueStock("/" + shipped.id + "/cancel", { reason: "late cancellation" }, 409);
const secondShipment = (await issueStock("/transfers", {
  ...movement, requestId: randomUUID(), lines: [{ itemId: stockSource, quantity: 2 }]
})).body;
assert.deepEqual(await batchQuantities(stockSource), [0, 1]);
const returned = (await issueStock("/" + secondShipment.id + "/cancel", { reason: "Returned to origin" }, 200)).body;
assert.equal(returned.status, "Cancelled");
await issueStock("/" + secondShipment.id + "/cancel", { reason: "Retry" }, 200);
assert.deepEqual(await batchQuantities(stockSource), [0, 3]);
await issueStock("/" + secondShipment.id + "/receive", { reason: "" }, 409, destinationToken);
const targetDocs = (await api(stockRoot + "?kind=Transfer", { token: destinationToken })).body;
assert.equal(targetDocs.totalCount, 2);
const recordedIssue = (await issueStock("/issues", {
  requestId: randomUUID(), purpose: "Procedure", note: "Treatment stock test", lines: [{ itemId: stockSource, quantity: 1 }]
})).body;
assert.equal(recordedIssue.issuePurpose, "Procedure");
assert.equal(recordedIssue.lines[0].batchNumber, "MOVE-LATER");
assert.equal((await stockLog(token, stockSource, recordedIssue.number))[0].type, "ProcedureExport");
const expiredBatch = (await receive(stockSource, "EXPIRED-LOT", -5, 2)).body;
const disposal = { requestId: randomUUID(), purpose: "Disposal", note: "Expired physical stock",
  lines: [{ itemId: stockSource, batchId: expiredBatch.id, quantity: 2 }] };
const disposed = (await issueStock("/issues", disposal)).body;
assert.equal(disposed.issuePurpose, "Disposal");
assert.equal(disposed.lines[0].batchId, expiredBatch.id);
assert.equal((await stockLog(token, stockSource, disposed.number))[0].type, "Disposal");
assert.deepEqual(await batchQuantities(stockSource), [0, 0, 2]);
const competingShipment = (await issueStock("/transfers", {
  ...movement, requestId: randomUUID(), lines: [{ itemId: stockSource, quantity: 1 }]
})).body;
const competing = await Promise.all([
  issueStock("/" + competingShipment.id + "/receive", { reason: "Received" }, null, destinationToken),
  issueStock("/" + competingShipment.id + "/cancel", { reason: "Returned" }, null, token)
]);
assert.deepEqual(competing.map((result) => result.response.status).sort(), [200, 409]);
const totalAfterCompeting = (await batchQuantities(stockSource)).reduce((sum, count) => sum + count, 0) +
  (await destinationBatches()).reduce((sum, lot) => sum + lot.quantityOnHand, 0);
assert.equal(totalAfterCompeting, 6);

const portalAccessPath = patientPath + "/portal-access";
const invitePath = portalAccessPath + "/invite";
const portal = "/portal";
await api(portal + "/me", { status: 401 });
await api(portal + "/me", { token, status: 401 });
await api(invitePath, { method: "POST", token: clerkToken, status: 403 });
await api(invitePath, { method: "POST", token: destinationToken, status: 404 });

const invitation = (await api(invitePath, { method: "POST", token })).body;
if (!(await api(portal + "/auth/google/config")).body.enabled) {
  await api(portal + "/auth/google/challenge", { method: "POST", status: 503 });
  await api(portal + "/auth/redeem", { method: "POST", payload: { code: invitation.code, linkGoogle: true }, status: 503 });
}
if (!(await api(portal + "/auth/otp/config")).body.enabled) {
  await api(portal + "/auth/otp/login/request", { method: "POST", payload: { phoneNumber: "0910000011" }, status: 503 });
  await api(portal + "/auth/redeem", { method: "POST", payload: { code: invitation.code, linkOtp: true }, status: 503 });
}
const redeem = (code) => api(portal + "/auth/redeem", { method: "POST", payload: { code }, status: null });
const redemptions = await Promise.all([redeem(invitation.code), redeem(invitation.code)]);
assert.deepEqual(redemptions.map(({ response }) => response.status).sort(), [200, 401]);
const portalToken = redemptions.find(({ response }) => response.ok).body.token;
const portalProfile = await api(portal + "/me", { portalToken });
assert.match(portalProfile.response.headers.get("cache-control"), /no-store/);
const listedPatient = (await api(`/patients?search=${nonce}`, { token })).body.items.find((item) => item.id === patient.id);
assert.match(listedPatient?.patientCode ?? "", /^BN-\d{6}$/);
assert.equal(portalProfile.body.fullName, patientFixture.fullName);
assert.equal(portalProfile.body.patientCode, listedPatient.patientCode);
await api(patientPath, { portalToken, status: 401 });

const firstVisits = (await api(portal + "/appointments", { portalToken })).body;
assert.equal(firstVisits.totalCount, 1);
assert.equal(firstVisits.items[0].id, appointmentId);
const visiblePrescriptions = (await api(portal + "/prescriptions", { portalToken })).body;
assert.deepEqual(visiblePrescriptions.items.map(({ code, status }) => [code, status]), [[dispensed.code, "Dispensed"]]);
assert.ok(visiblePrescriptions.items.every((order) => !("diagnosis" in order) && !("notes" in order)));
const portalDoctors = (await api(portal + "/doctors", { portalToken })).body;
assert.ok(portalDoctors.some(({ id }) => id === doctor.id));
const availablePath = portal + `/availability?doctorId=${doctor.id}&date=${tomorrow}`;
const openSlots = (await api(availablePath, { portalToken })).body;
assert.deepEqual(openSlots.map(({ startsAt }) => Date.parse(startsAt)), [Date.parse(starts("19:00"))]);
const selfBooking = { doctorId: doctor.id, startsAt: openSlots[0].startsAt, reason: "Synthetic portal booking" };
const simultaneousBookings = await Promise.all(Array.from({ length: 2 }, () => api(portal + "/appointments", {
  method: "POST", portalToken, payload: selfBooking, status: null
})));
assert.deepEqual(simultaneousBookings.map(({ response }) => response.status).sort(), [201, 409]);
const selfBookedId = simultaneousBookings.find(({ response }) => response.ok).body.id;
const staffVisits = (await api(patientPath + "/appointments", { token })).body;
assert.ok(staffVisits.items.some(({ id, status }) => id === selfBookedId && status === "Pending"));
assert.deepEqual((await api(availablePath, { portalToken })).body, []);

await api(portalAccessPath, { method: "DELETE", token, status: 204 });
await api(portal + "/me", { portalToken, status: 401 });
const newInvitation = (await api(invitePath, { method: "POST", token })).body;
const newerSession = await redeem(newInvitation.code);
assert.equal(newerSession.response.status, 200);
await api(portal + "/auth/session", { method: "DELETE", portalToken: newerSession.body.token, status: 204 });
await api(portal + "/me", { portalToken: newerSession.body.token, status: 401 });
const invitesLog = (await api("/admin/audit-logs?operation=portal.invite", { token })).body;
assert.equal(invitesLog.totalCount, 2);
assert.ok(!JSON.stringify(invitesLog).includes(invitation.code));
const revokeLog = (await api("/admin/audit-logs?operation=portal.revoke", { token })).body;
assert.equal(revokeLog.totalCount, 1);

const auditPath = "/admin/audit-logs";
const alertsPath = auditPath + "/security-alerts";
await api(alertsPath, { token: clerkToken, status: 403 });
const accessFixtures = [];
for (let index = 0; index < 30; index++) {
  const fixture = (await post("/patients", { fullName: `Audit fixture ${index}`, patientCode: `AUDIT-${nonce}-${index}` })).body;
  accessFixtures.push(fixture.id);
}
await Promise.all(accessFixtures.map((id) => api(`/patients/${id}`, { token })));
await api(`/patients/${accessFixtures[0]}`, { token });
const alertRows = (await api(alertsPath, { token })).body;
assert.ok(alertRows.some((row) => row.kind === "patient.read_detail" && row.actorId === admin.user.id && row.clinicId === clinicId && row.count === 30));
const expectedReads = (await api(auditPath + "?operation=patient.read_detail", { token })).body;
assert.equal(expectedReads.totalCount, 31);
assert.ok(expectedReads.items.every(({ reason, before, after }) => !reason && !before && !after));

const auditExport = { method: "POST", token, payload: { operation: "patient.read_detail" } };
await api(auditPath + "/export", { ...auditExport, token: clerkToken, adminPassword: "Password123!", status: 403 });
await api(auditPath + "/export", { ...auditExport, status: 403 });
const exportResponse = await fetch(new URL(`/api/v1${auditPath}/export`, origin), {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "X-Admin-Password": "Password123!"
  },
  body: JSON.stringify(auditExport.payload)
});
assert.equal(exportResponse.status, 200);
assert.match(exportResponse.headers.get("content-type"), /^text\/csv/);
assert.match(exportResponse.headers.get("content-disposition"), /audit-logs\.csv/);
assert.match(exportResponse.headers.get("cache-control"), /no-store/);
const csv = await exportResponse.text();
assert.equal(csv.trim().split("\r\n").length, 32);
assert.ok(csv.includes(accessFixtures[0]) && !csv.includes("Audit fixture"));
assert.equal((await api(auditPath + "?operation=audit.export", { token })).body.totalCount, 1);

console.log("Clinic smoke passed: health, access, booking, medical workspace, prescriptions, staff administration, billing and refunds, dashboards, suppliers, stock documents, transfers, patient portal, audit alerts and CSV exports.");
