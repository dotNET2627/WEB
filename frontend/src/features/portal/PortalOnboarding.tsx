"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { portalAuthPath } from "@/lib/portal-auth";
import { PortalError, requestPortal } from "@/lib/portal-client";

type Clinic = { id: string; name: string };
type InvalidField = "clinicId" | "fullName" | "phoneNumber" | "dateOfBirth" | "consent";

const phonePattern = /^\+?[0-9 .()\-]{8,40}$/;

function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function PortalOnboarding({ fullName, onCreated }: { fullName: string | null; onCreated: () => void }) {
  const [clinics, setClinics] = useState<Clinic[]>();
  const [clinicsError, setClinicsError] = useState("");
  const [clinicAttempt, setClinicAttempt] = useState(0);
  const [clinicId, setClinicId] = useState("");
  const [name, setName] = useState(fullName ?? "");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [consent, setConsent] = useState(false);
  const [invalid, setInvalid] = useState<InvalidField>();
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setClinics(undefined);
    setClinicsError("");
    void requestPortal<Clinic[]>("clinics", { signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return;
        setClinics(items);
        if (items.length === 1) setClinicId(items[0].id);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        if (cause instanceof PortalError && cause.status === 401) return expireSession();
        setClinicsError(cause instanceof PortalError ? cause.message : "Không thể tải chi nhánh. Hãy thử lại.");
      });
    return () => controller.abort();
  }, [clinicAttempt]);

  function expireSession() {
    window.location.replace(portalAuthPath("login", "/portal/dashboard"));
  }

  function clearError() {
    setError("");
    setConflict(false);
    setInvalid(undefined);
  }

  function fail(field: InvalidField, message: string) {
    setInvalid(field);
    setError(message);
    return false;
  }

  function validate() {
    const trimmedName = name.trim();
    if (trimmedName.length === 0 || trimmedName.length > 200) {
      return fail("fullName", "Nhập họ và tên (tối đa 200 ký tự).");
    }
    if (!phonePattern.test(phoneNumber.trim())) {
      return fail("phoneNumber", "Nhập số điện thoại hợp lệ.");
    }
    if (dateOfBirth && dateOfBirth > today()) {
      return fail("dateOfBirth", "Ngày sinh không được sau hôm nay.");
    }
    if (!consent) {
      return fail("consent", "Bạn cần đồng ý để phòng khám lưu thông tin cá nhân.");
    }
    if (!clinicId) return fail("clinicId", "Chọn chi nhánh bạn muốn tạo hồ sơ.");
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setConflict(false);
    if (!validate()) return;

    setBusy(true);
    try {
      await requestPortal<void>("profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId,
          fullName: name.trim(),
          phoneNumber: phoneNumber.trim(),
          dateOfBirth: dateOfBirth || null,
          consent: true
        })
      });
      onCreated();
    } catch (cause) {
      if (cause instanceof PortalError && cause.status === 401) return expireSession();
      if (cause instanceof PortalError && cause.status === 409) {
        setConflict(true);
        setError("Tài khoản đã có hồ sơ. Tải lại trang để tiếp tục.");
      } else {
        setError(cause instanceof Error ? cause.message : "Không thể tạo hồ sơ. Hãy thử lại.");
      }
    } finally {
      setBusy(false);
    }
  }

  // The landing page stylesheet sets `main > section { min-height: 100svh }`.
  return (
    <section style={{ minHeight: 0 }} className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-semibold text-brand">Cổng bệnh nhân</p>
      <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900">Tạo hồ sơ tại phòng khám</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Tài khoản của bạn đã sẵn sàng. Chọn chi nhánh và nhập số điện thoại để tạo hồ sơ. Phòng khám sẽ xác minh khi bạn đến lần đầu.
      </p>

      {clinicsError ? (
        <div className="mt-5">
          <p role="alert" className="text-sm text-rose-800">{clinicsError}</p>
          <button type="button" className="mt-3 text-sm font-semibold text-teal-800 underline"
            onClick={() => setClinicAttempt((count) => count + 1)}>Thử lại</button>
        </div>
      ) : !clinics ? (
        <p role="status" className="mt-5 text-sm text-slate-600">Đang tải chi nhánh…</p>
      ) : clinics.length === 0 ? (
        <div className="mt-5">
          <p role="alert" className="text-sm text-rose-800">Hiện chưa có chi nhánh nhận tạo hồ sơ.</p>
          <button type="button" className="mt-3 text-sm font-semibold text-teal-800 underline"
            onClick={() => setClinicAttempt((count) => count + 1)}>Thử lại</button>
        </div>
      ) : (
        <form className="mt-5 space-y-4" noValidate aria-busy={busy} onSubmit={submit}>
          {clinics.length === 1 ? (
            <div>
              <p className="text-sm font-medium text-slate-900">Chi nhánh</p>
              <p className="mt-1 text-sm text-slate-700">{clinics[0].name}</p>
            </div>
          ) : (
            <div>
              <label htmlFor="onboarding-clinic" className="text-sm font-medium text-slate-900">Chi nhánh</label>
              <select id="onboarding-clinic" className="ui-field mt-1" required value={clinicId}
                aria-invalid={invalid === "clinicId" ? true : undefined}
                aria-describedby={invalid === "clinicId" ? "onboarding-error" : undefined}
                onChange={(event) => { setClinicId(event.target.value); clearError(); }}>
                <option value="">Chọn chi nhánh</option>
                {clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="onboarding-name" className="text-sm font-medium text-slate-900">Họ và tên</label>
            <input id="onboarding-name" className="ui-field mt-1" name="name" autoComplete="name" required
              maxLength={200} value={name} readOnly={busy}
              aria-invalid={invalid === "fullName" ? true : undefined}
              aria-describedby={invalid === "fullName" ? "onboarding-error" : undefined}
              onChange={(event) => { setName(event.target.value); clearError(); }} />
          </div>

          <div>
            <label htmlFor="onboarding-phone" className="text-sm font-medium text-slate-900">Số điện thoại</label>
            <input id="onboarding-phone" className="ui-field mt-1" name="phone" type="tel" inputMode="tel"
              autoComplete="tel" required maxLength={40} pattern="^\+?[0-9 .()\-]{8,40}$"
              value={phoneNumber} readOnly={busy}
              aria-invalid={invalid === "phoneNumber" ? true : undefined}
              aria-describedby={invalid === "phoneNumber" ? "onboarding-error" : undefined}
              onChange={(event) => { setPhoneNumber(event.target.value); clearError(); }} />
          </div>

          <div>
            <label htmlFor="onboarding-dob" className="text-sm font-medium text-slate-900">Ngày sinh (không bắt buộc)</label>
            <input id="onboarding-dob" className="ui-field mt-1" name="birthdate" type="date" autoComplete="bday"
              max={today()} value={dateOfBirth} readOnly={busy}
              aria-invalid={invalid === "dateOfBirth" ? true : undefined}
              aria-describedby={invalid === "dateOfBirth" ? "onboarding-error" : undefined}
              onChange={(event) => { setDateOfBirth(event.target.value); clearError(); }} />
          </div>

          <div>
            <label htmlFor="onboarding-consent" className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
              <input id="onboarding-consent" type="checkbox" className="mt-1 size-4 shrink-0 accent-teal-700"
                checked={consent} disabled={busy}
                aria-invalid={invalid === "consent" ? true : undefined}
                aria-describedby={invalid === "consent" ? "onboarding-error" : undefined}
                onChange={(event) => { setConsent(event.target.checked); clearError(); }} />
              <span>Tôi đồng ý để phòng khám lưu thông tin cá nhân nhằm tạo hồ sơ và liên hệ về lịch hẹn.</span>
            </label>
          </div>

          {error && (
            <p id="onboarding-error" role="alert" className="text-sm text-rose-800">
              {error}
              {conflict && (
                <Link href="/portal/account" className="ml-1 font-semibold underline">Mở tài khoản</Link>
              )}
            </p>
          )}

          <button type="submit" className="ui-button-primary w-full" disabled={busy}>
            {busy ? "Đang tạo hồ sơ…" : "Tạo hồ sơ và vào sổ khám"}
          </button>
        </form>
      )}

      <p className="mt-4 text-sm leading-relaxed text-slate-600">
        Phòng khám sẽ cấp mã bệnh nhân sau khi xác minh. Bạn có thể đặt lịch ngay bây giờ.
      </p>
      <Link href="/portal/account" className="inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline">
        Đã có hồ sơ tại phòng khám? Liên kết bằng mã
      </Link>
    </section>
  );
}
