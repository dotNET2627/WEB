"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, CalendarDays, Check, Clock3, MapPin, Stethoscope } from "lucide-react";
import { PortalError, requestPortal } from "@/lib/portal-client";
import { clinicTime, dateTime, type Doctor, type PortalClinic, type Slot } from "./portal-types";
import { portalCardPadded, portalPrimaryButton, portalSecondaryButton } from "@/components/portal/portal-ui";

const dateFormat = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: clinicTime });
const timeFormat = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: clinicTime });
const fieldClass = "mt-1.5 w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-teal-700";

function slotPeriod(startsAt: string) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: clinicTime }).format(new Date(startsAt)));
  if (hour < 12) return "Sáng";
  if (hour < 17) return "Chiều";
  return "Tối";
}

function Stepper({ step }: { step: 1 | 2 }) {
  const items = [
    { n: 1 as const, label: "Chọn lịch" },
    { n: 2 as const, label: "Xem lại" },
  ];
  return (
    <ol className="flex items-center gap-2 text-xs font-semibold sm:text-sm" aria-label="Tiến trình đặt lịch">
      {items.map((item, index) => {
        const active = step === item.n;
        const done = step > item.n;
        return (
          <li key={item.n} className="flex min-w-0 items-center gap-2">
            <span className={`grid size-7 shrink-0 place-items-center rounded-full ${active || done ? "bg-brand text-white" : "bg-slate-100 text-slate-500"}`} aria-hidden="true">
              {done ? <Check size={14} /> : item.n}
            </span>
            <span className={active ? "text-slate-900" : "text-slate-500"}>{item.label}</span>
            {index < items.length - 1 && <span className="h-px w-6 bg-slate-200 sm:w-10" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

export function AppointmentBooking({
  doctors,
  doctorsLoading = false,
  doctorsError = "",
  clinics,
  selectedClinicId,
  onClinicChange,
  onJoinClinic,
  joiningClinicId,
  onBooked,
  onExpired,
}: {
  doctors: Doctor[];
  doctorsLoading?: boolean;
  doctorsError?: string;
  clinics?: PortalClinic[];
  selectedClinicId?: string;
  onClinicChange?: (clinicId: string) => void;
  onJoinClinic?: (clinicId: string) => Promise<void>;
  joiningClinicId?: string | null;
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
  const branchAware = Boolean(clinics && clinics.length > 0);
  const selectedClinic = branchAware ? clinics!.find((clinic) => clinic.id === selectedClinicId) : undefined;
  const needsJoin = branchAware && selectedClinic !== undefined && !selectedClinic.joined;
  const clinicParam = branchAware && selectedClinicId ? selectedClinicId : undefined;
  const key = `${clinicParam ?? ""}/${doctorId}/${date}/${attempt}`;
  const current = availability?.key === key ? availability : undefined;
  const selection = current?.slots?.find((slot) => slot.startsAt === startsAt);
  const selectedDoctor = doctors.find((d) => d.id === doctorId);
  const today = new Date();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const reviewRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const mountedClinic = useRef(selectedClinicId);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    (step === 2 ? reviewRef : titleRef).current?.focus();
  }, [step]);
  useEffect(() => {
    if (mountedClinic.current === selectedClinicId) return;
    mountedClinic.current = selectedClinicId;
    setStep(1);
    setDoctorId("");
    setDate("");
    setStartsAt("");
    setError("");
    setNotice("");
  }, [selectedClinicId]);

  useEffect(() => {
    if (!doctorId || !date || needsJoin) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ doctorId, date });
    if (clinicParam) query.set("clinicId", clinicParam);
    void requestPortal<Slot[]>(`availability?${query}`, { signal: controller.signal })
      .then((slots) => setAvailability({ key, slots }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof PortalError && error.status === 401) return onExpired();
        setAvailability({ key, error: error instanceof PortalError ? error.message : "Chưa thể tải lịch trống." });
      });
    return () => controller.abort();
  }, [clinicParam, date, doctorId, key, needsJoin, onExpired]);

  const refresh = () => {
    setStartsAt("");
    setAttempt((value) => value + 1);
  };

  async function joinClinic() {
    if (!selectedClinic || !onJoinClinic) return;
    setError("");
    setNotice("");
    try {
      await onJoinClinic(selectedClinic.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể thêm hồ sơ tại chi nhánh này.");
    }
  }

  const slotGroups = current?.slots ? (["Sáng", "Chiều", "Tối"] as const).map((label) => ({
    label,
    slots: current.slots!.filter((slot) => slotPeriod(slot.startsAt) === label),
  })).filter((group) => group.slots.length > 0) : [];

  return (
    <section id="booking" className={`${portalCardPadded} scroll-mt-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 ref={titleRef} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">Đặt lịch khám</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">Bạn có thể chọn lịch trong 60 ngày tới. Phòng khám sẽ xác nhận yêu cầu.</p>
        </div>
        <Stepper step={step} />
      </div>

      {branchAware && (
        <fieldset className="mt-5">
          <legend className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <Building2 size={15} className="text-brand" aria-hidden="true" /> Chọn chi nhánh khám
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {clinics!.map((clinic) => {
              const active = clinic.id === selectedClinicId;
              return (
                <label key={clinic.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${active ? "border-brand bg-brand-soft/50 ring-2 ring-brand/15" : "border-slate-200 bg-white hover:border-brand/40"}`}>
                  <input type="radio" name="clinic" className="sr-only" checked={active}
                    onChange={() => { onClinicChange?.(clinic.id); setError(""); }} />
                  <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${active ? "bg-brand text-white" : "bg-slate-100 text-slate-500"}`} aria-hidden="true">
                    <MapPin size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900">{clinic.name}</span>
                    <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${clinic.joined ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                      {clinic.joined ? "Đã có hồ sơ" : "Chưa có hồ sơ"}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {needsJoin && selectedClinic ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Bạn chưa có hồ sơ tại {selectedClinic.name}.</p>
          <p className="mt-1 leading-relaxed">Thêm hồ sơ tại chi nhánh này để đặt lịch. Phòng khám sẽ xác minh khi bạn đến lần đầu.</p>
          <button type="button" disabled={joiningClinicId === selectedClinic.id} onClick={() => void joinClinic()}
            className={`${portalPrimaryButton} mt-3`}>
            {joiningClinicId === selectedClinic.id ? "Đang thêm hồ sơ…" : "Thêm hồ sơ tại chi nhánh này"}
          </button>
        </div>
      ) : doctorsError ? (
        <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{doctorsError}</p>
      ) : doctorsLoading && doctors.length === 0 ? (
        <p role="status" className="mt-5 text-sm text-slate-600">Đang tải thông tin đặt lịch…</p>
      ) : doctors.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">Phòng khám chưa mở lịch trực tuyến. Hãy liên hệ nơi bạn đăng ký khám để đặt lịch.</p>
      ) : !needsJoin && (
        <form className="mt-5 space-y-5" onSubmit={async (event) => {
          event.preventDefault();
          if (step !== 2 || !selection || pending || needsJoin) return;
          setPending(true);
          setNotice("");
          setError("");
          try {
            await requestPortal("appointments", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                doctorId,
                startsAt: selection.startsAt,
                reason: reason.trim(),
                ...(clinicParam ? { clinicId: clinicParam } : {})
              })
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
          <fieldset disabled={pending} className="space-y-5">
            {step === 1 ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5"><Stethoscope size={15} className="text-brand" aria-hidden="true" /> Bác sĩ</span>
                    <select value={doctorId} required className={fieldClass} onChange={(event) => {
                      setDoctorId(event.target.value);
                      setStartsAt("");
                      setError("");
                    }}>
                      <option value="">Chọn bác sĩ</option>
                      {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}{doctor.specialty ? ` · ${doctor.specialty}` : ""}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5"><CalendarDays size={15} className="text-brand" aria-hidden="true" /> Ngày khám</span>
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
                    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
                      <p role="alert" className="text-sm text-rose-800">{current.error}</p>
                      <button type="button" className="text-sm font-semibold text-rose-800 underline" onClick={refresh}>Tải lại giờ trống</button>
                    </div>
                  ) : !current ? (
                    <div role="status" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                      <Clock3 size={16} className="animate-pulse" aria-hidden="true" /> Đang tìm giờ trống…
                    </div>
                  ) : current.slots?.length === 0 ? (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">Ngày này hết giờ trống. Hãy chọn ngày khác.</p>
                  ) : (
                    <fieldset className="space-y-4">
                      <legend className="text-sm font-semibold text-slate-800">Giờ khám <span className="font-normal text-slate-500">(giờ Việt Nam)</span></legend>
                      {slotGroups.map((group) => (
                        <div key={group.label} className="rounded-xl border border-slate-200 p-3">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{group.label}</p>
                          <div className="flex flex-wrap gap-2">
                            {group.slots.map((slot) => (
                              <label key={slot.startsAt} className="cursor-pointer">
                                <input className="peer sr-only" type="radio" name="slot" checked={selection?.startsAt === slot.startsAt}
                                  onChange={() => setStartsAt(slot.startsAt)} />
                                <span className="inline-flex min-h-11 min-w-16 items-center justify-center rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-700 transition peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-700">
                                  {timeFormat.format(new Date(slot.startsAt))}
                                </span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </fieldset>
                  )
                )}
              </>
            ) : (
              <>
                <div className="rounded-xl border border-brand/20 bg-brand-soft/60 p-4 text-sm">
                  <h3 ref={reviewRef} tabIndex={-1} className="font-semibold text-slate-900 outline-none">Xem lại yêu cầu đặt lịch</h3>
                  <dl className="mt-3 grid gap-2 text-slate-700 sm:grid-cols-2">
                    {selectedClinic && (
                      <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chi nhánh</dt><dd className="mt-0.5 font-medium">{selectedClinic.name}</dd></div>
                    )}
                    <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bác sĩ</dt><dd className="mt-0.5 font-medium">{selectedDoctor ? `${selectedDoctor.name}${selectedDoctor.specialty ? ` · ${selectedDoctor.specialty}` : ""}` : ""}</dd></div>
                    <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Giờ khám</dt><dd className="mt-0.5 font-medium">{selection ? dateTime.format(new Date(selection.startsAt)) : ""}</dd></div>
                  </dl>
                </div>
                <label className="block text-sm font-semibold text-slate-800">Lý do khám <span className="font-normal text-slate-600">(tùy chọn)</span>
                  <textarea value={reason} maxLength={500} rows={3} className={fieldClass} placeholder="Ví dụ: đau răng hàm dưới, tái khám..."
                    onChange={(event) => setReason(event.target.value)} />
                </label>
              </>
            )}
          </fieldset>

          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
          {notice && <p role="status" className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">{notice}</p>}

          {step === 1 ? (
            <div key="booking-step1-actions" className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">Sau khi gửi, phòng khám sẽ xác nhận lịch hẹn của bạn.</p>
              <button key="booking-continue" type="button" disabled={!selection || pending} onClick={() => setStep(2)} className={portalPrimaryButton}>
                Tiếp tục
              </button>
            </div>
          ) : (
            <div key="booking-step2-actions" className="flex flex-wrap gap-3">
              <button key="booking-back" type="button" disabled={pending} onClick={() => setStep(1)} className={portalSecondaryButton}>
                Quay lại
              </button>
              <button key="booking-submit" type="submit" disabled={!selection || pending} className={portalPrimaryButton}>
                {pending ? "Đang gửi…" : "Gửi yêu cầu đặt lịch"}
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
