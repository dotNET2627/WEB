"use client";

import { useEffect, useRef, useState } from "react";
import { PortalError, requestPortal } from "@/lib/portal-client";
import { clinicTime, dateTime, type Doctor, type Slot } from "./portal-types";

const dateFormat = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: clinicTime });
const timeFormat = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: clinicTime });
const fieldClass = "mt-1.5 w-full min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-teal-700";

export function AppointmentBooking({ doctors, onBooked, onExpired }: {
  doctors: Doctor[];
  onBooked: () => void;
  onExpired: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [reason, setReason] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [availability, setAvailability] = useState<{ key: string; slots?: Slot[]; error?: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const key = `${doctorId}/${date}/${attempt}`;
  const current = availability?.key === key ? availability : undefined;
  const selection = current?.slots?.find((slot) => slot.startsAt === startsAt);
  const selectedDoctor = doctors.find((d) => d.id === doctorId);
  const today = new Date();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    (step === 2 ? reviewRef : titleRef).current?.focus();
  }, [step]);

  useEffect(() => {
    if (!doctorId || !date) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ doctorId, date });
    void requestPortal<Slot[]>(`availability?${query}`, { signal: controller.signal })
      .then((slots) => setAvailability({ key, slots }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof PortalError && error.status === 401) return onExpired();
        setAvailability({ key, error: error instanceof PortalError ? error.message : "Chưa thể tải lịch trống." });
      });
    return () => controller.abort();
  }, [date, doctorId, key, onExpired]);

  const refresh = () => {
    setStartsAt("");
    setAttempt((value) => value + 1);
  };

  return (
    <section id="booking" className="scroll-mt-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <h2 ref={titleRef} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">Đặt lịch khám</h2>
      <p className="mt-1 text-sm text-slate-600">Bạn có thể chọn lịch trong 60 ngày tới. Phòng khám sẽ xác nhận yêu cầu.</p>
      {doctors.length === 0 ? (
        <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">Phòng khám chưa mở lịch trực tuyến. Hãy liên hệ nơi bạn đăng ký khám để đặt lịch.</p>
      ) : (
        <form className="mt-5 space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          if (step !== 2 || !selection || pending) return;
          setPending(true);
          setNotice("");
          setError("");
          try {
            await requestPortal("appointments", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ doctorId, startsAt: selection.startsAt, reason: reason.trim() })
            });
            setNotice(`Đã gửi yêu cầu đặt lịch lúc ${dateTime.format(new Date(selection.startsAt))}. Vui lòng chờ phòng khám xác nhận.`);
            setReason("");
            setStep(1);
            refresh();
            onBooked();
          } catch (error) {
            if (error instanceof PortalError && error.status === 401) return onExpired();
            if (error instanceof PortalError && error.status === 409) { refresh(); setStep(1); }
            setError(error instanceof PortalError ? error.message : "Không thể gửi yêu cầu. Hãy kiểm tra danh sách lịch hẹn trước khi thử lại.");
          } finally {
            setPending(false);
          }
        }}>
          <fieldset disabled={pending} className="space-y-4">
            {step === 1 ? (<>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Bác sĩ
                <select value={doctorId} required className={fieldClass} onChange={(event) => {
                  setDoctorId(event.target.value);
                  setStartsAt("");
                  setError("");
                }}>
                  <option value="">Chọn bác sĩ</option>
                  {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}{doctor.specialty ? ` · ${doctor.specialty}` : ""}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Ngày khám
                <input type="date" value={date} required min={dateFormat.format(today)}
                  max={dateFormat.format(new Date(today.getTime() + 60 * 86_400_000))}
                  className={fieldClass} onChange={(event) => {
                    setDate(event.target.value);
                    setStartsAt("");
                    setError("");
                  }} />
              </label>
            </div>
            {doctorId && date && (
              current?.error ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p role="alert" className="text-sm text-rose-800">{current.error}</p>
                  <button type="button" className="text-sm font-semibold text-teal-800 underline" onClick={refresh}>Tải lại giờ trống</button>
                </div>
              ) : !current ? <p role="status" className="text-sm text-slate-600">Đang tìm giờ trống…</p>
                : current.slots?.length === 0 ? <p className="text-sm text-slate-600">Ngày này hết giờ trống. Hãy chọn ngày khác.</p>
                  : (
                    <fieldset>
                      <legend className="mb-2 text-sm font-medium">Giờ khám (giờ Việt Nam)</legend>
                      <div className="flex flex-wrap gap-2">
                        {current.slots?.map((slot) => (
                          <label key={slot.startsAt} className="cursor-pointer">
                            <input className="peer sr-only" type="radio" name="slot" checked={selection?.startsAt === slot.startsAt}
                              onChange={() => setStartsAt(slot.startsAt)} />
                            <span className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-medium peer-checked:border-teal-800 peer-checked:bg-teal-50 peer-checked:text-teal-900 peer-focus-visible:outline-2 peer-focus-visible:outline-teal-700">
                              {timeFormat.format(new Date(slot.startsAt))}
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )
            )}
            </>) : (<>
              <div className="rounded-xl bg-slate-50 p-4 text-sm">
                <h3 ref={reviewRef} tabIndex={-1} className="font-semibold outline-none">Xem lại yêu cầu đặt lịch</h3>
                <dl className="mt-2 space-y-1 text-slate-700">
                  <div className="flex flex-wrap gap-x-2"><dt className="font-medium">Bác sĩ:</dt><dd>{selectedDoctor ? `${selectedDoctor.name}${selectedDoctor.specialty ? ` · ${selectedDoctor.specialty}` : ""}` : ""}</dd></div>
                  <div className="flex flex-wrap gap-x-2"><dt className="font-medium">Giờ khám:</dt><dd>{selection ? dateTime.format(new Date(selection.startsAt)) : ""}</dd></div>
                </dl>
              </div>
              <label className="block text-sm font-medium">Lý do khám <span className="font-normal text-slate-600">(tùy chọn)</span>
                <textarea value={reason} maxLength={500} rows={2} className={fieldClass} onChange={(event) => setReason(event.target.value)} />
              </label>
            </>)}
          </fieldset>
          {step === 1 ? (
            <button type="button" disabled={!selection || pending} onClick={() => setStep(2)} className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60">
              Tiếp tục
            </button>
          ) : (
            <div className="flex flex-wrap gap-3">
              <button type="button" disabled={pending} onClick={() => setStep(1)} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold disabled:opacity-60">
                Quay lại
              </button>
              <button disabled={!selection || pending} className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60">
                {pending ? "Đang gửi…" : "Gửi yêu cầu đặt lịch"}
              </button>
            </div>
          )}
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          {notice && <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm text-teal-900">{notice}</p>}
        </form>
      )}
    </section>
  );
}
