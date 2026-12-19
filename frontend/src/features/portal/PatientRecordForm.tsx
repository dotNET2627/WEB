"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, EyeOff, Mail } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";
import { portalDestination } from "@/lib/portal-auth";

type Action = "lookup" | "send" | "verify" | "skip";
type Step = { emailHint?: string | null; canSkip: boolean; sent: boolean };

export function PatientRecordForm({ returnUrl }: { returnUrl: string }) {
  const [patientCode, setPatientCode] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<Step>();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<Action>();
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const codeField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function submit(action: Action) {
    if (busy || (action === "send" && wait)) return;
    setBusy(action);
    setError("");
    try {
      const next = await requestPortal<Step>("patient", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, patientCode: patientCode.trim(), birthDate,
          email: step?.emailHint ? undefined : email.trim(), code: code.trim() }),
      });
      if (action === "verify" || action === "skip") {
        window.location.replace(portalDestination(returnUrl));
        return;
      }
      setStep(next);
      if (action === "send") {
        setWait(60);
        setCode("");
        requestAnimationFrame(() => codeField.current?.focus());
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể đăng nhập.");
    }
    setBusy(undefined);
  }

  const message = error && <p role="alert" className="text-sm text-rose-800">{error}</p>;
  if (!step) return (
    <form method="post" className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submit("lookup"); }}>
      <div>
        <label htmlFor="patient-code" className="mb-1.5 block text-sm font-semibold">Mã bệnh nhân</label>
        <input className="ui-field uppercase" id="patient-code" autoComplete="username" placeholder="BN-000001"
          maxLength={50} required value={patientCode} onChange={(event) => setPatientCode(event.target.value)} />
      </div>
      <div>
        <label htmlFor="patient-birth" className="mb-1.5 block text-sm font-semibold">Ngày sinh (DDMMYYYY)</label>
        <div className="relative">
          <input id="patient-birth" className="ui-field pr-12" type={visible ? "text" : "password"} required
            inputMode="numeric" autoComplete="current-password" maxLength={10} aria-describedby="birth-help"
            placeholder="DDMMYYYY" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
          <button type="button" aria-label={visible ? "Ẩn ngày sinh" : "Hiện ngày sinh"}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-600" onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        <p id="birth-help" className="mt-1.5 text-sm text-slate-600">Ví dụ ngày sinh 15/05/1990 thì nhập 15051990.</p>
      </div>
      {message}
      <button type="submit" className="ui-button-primary w-full" disabled={!!busy}>{busy ? "Đang kiểm tra…" : "Đăng nhập"}</button>
    </form>
  );

  return (
    <div className="space-y-4">
      <button type="button" className="flex items-center gap-2 text-sm font-semibold text-teal-800" disabled={!!busy}
        onClick={() => { setStep(undefined); setError(""); setCode(""); setBirthDate(""); setEmail(""); setWait(0); setVisible(false); }}>
        <ArrowLeft size={16} /> Đổi mã bệnh nhân
      </button>
      <form method="post" className="space-y-3" onSubmit={(event) => { event.preventDefault(); void submit("send"); }}>
        <label htmlFor="record-email" className="block text-sm font-semibold">Email nhận mã</label>
        <input id="record-email" className="ui-field" type={step.emailHint ? "text" : "email"} autoComplete="email"
          value={step.emailHint || email} required maxLength={254} placeholder="ban@gmail.com"
          readOnly={!!step.emailHint || step.sent || !!busy} onChange={(event) => setEmail(event.target.value)} />
        {!step.emailHint && !step.canSkip && <p className="text-sm text-slate-600">Nhập email đã được phòng khám xác nhận cho hồ sơ này.</p>}
        <button className={step.sent ? "ui-button w-full" : "ui-button-primary w-full"} disabled={!!busy || wait > 0}>
          <Mail size={16} /> {wait ? `Gửi lại sau ${wait}s` : busy === "send" ? "Đang gửi…" : step.sent ? "Gửi lại mã" : "Lấy mã"}
        </button>
      </form>
      {step.sent && (
        <form method="post" className="space-y-3" onSubmit={(event) => { event.preventDefault(); void submit("verify"); }}>
          <p role="status" className="text-sm text-teal-800">Đã gửi mã qua email. Mã có hiệu lực 15 phút.</p>
          <label htmlFor="record-otp" className="block text-sm font-semibold">Mã xác minh</label>
          <input ref={codeField} id="record-otp" className="ui-field font-mono uppercase" autoComplete="one-time-code" required
            value={code} maxLength={12} placeholder="12 ký tự" onChange={(event) => setCode(event.target.value)} />
          <button className="ui-button-primary w-full" disabled={!!busy}>Vào sổ khám</button>
        </form>
      )}
      {message}
      {step.canSkip && <button type="button" className="ui-button w-full" disabled={!!busy}
        onClick={() => void submit("skip")}>{busy === "skip" ? "Đang mở…" : "Bỏ qua"}</button>}
    </div>
  );
}
