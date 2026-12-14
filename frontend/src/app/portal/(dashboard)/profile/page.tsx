"use client";

import Link from "next/link";
import { useState } from "react";
import { requestPortal } from "@/lib/portal-client";
import { usePortalData } from "@/features/portal/PortalRecords";
import type { PortalProfileSummary, PortalProfiles, Profile } from "@/features/portal/portal-types";
import { EmptyState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";

const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";
const relationshipLabels: Record<string, string> = {
  Self: "Chính chủ", Child: "Con", Parent: "Cha/mẹ", Spouse: "Vợ/chồng", Other: "Khác",
};

export default function PortalProfilePage() {
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | boolean>(false);
  const [error, setError] = useState("");
  const profiles = usePortalData<PortalProfiles>("profiles", attempt);
  const me = usePortalData<Profile>("me", attempt);
  const retry = () => setAttempt((count) => count + 1);

  const switchProfile = async (profile: PortalProfileSummary) => {
    setError("");
    setBusy(profile.patientId);
    try {
      await requestPortal(`profiles/${profile.patientId}/select`, { method: "POST" });
      window.location.replace("/portal/dashboard");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể chuyển hồ sơ. Hãy thử lại.");
      setBusy(false);
    }
  };

  const logout = async () => {
    setError("");
    setBusy("logout");
    try {
      await requestPortal("session", { method: "DELETE" });
      window.location.replace("/portal/login");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể đăng xuất.");
      setBusy(false);
    }
  };

  if (!profiles?.data) {
    return profiles?.error ? <ErrorState message={profiles.error} onRetry={retry} /> : <ListSkeleton />;
  }

  const data = profiles.data;
  const list = data.profiles;
  const active = list.find((profile) => profile.patientId === data.activePatientId);
  const currentName = active?.fullName ?? me?.data?.fullName;
  const currentCode = active?.patientCode ?? me?.data?.patientCode;
  const currentClinic = active?.clinicName ?? me?.data?.clinicName;

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Tài khoản</h1>
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}

      <section className={cardClass}>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Hồ sơ hiện tại</h2>
        {currentName ? (
          <dl className="mt-3 space-y-2 text-sm text-slate-700">
            <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Họ tên:</dt><dd>{currentName}</dd></div>
            <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Mã bệnh nhân:</dt><dd>{currentCode ?? "Chưa cấp mã"}</dd></div>
            {currentClinic && <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Chi nhánh:</dt><dd>{currentClinic}</dd></div>}
            {active && <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Quan hệ:</dt><dd>{relationshipLabels[active.relationship] ?? active.relationship}</dd></div>}
          </dl>
        ) : (
          <p className="mt-3 text-sm text-slate-700">Chưa chọn hồ sơ. Hãy chọn hồ sơ bên dưới để tiếp tục.</p>
        )}
        {me?.data?.verificationStatus === "Pending" && (
          <p className="mt-3">
            <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
              Chưa xác minh · phòng khám sẽ xác minh khi bạn đến
            </span>
          </p>
        )}
      </section>

      {list.length === 0 && <EmptyState message="Tài khoản này chưa liên kết hồ sơ nào." />}

      {list.length > 1 && (
        <section className={cardClass}>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">Chuyển hồ sơ</h2>
          <ul className="mt-4 space-y-3">
            {list.map((profile) => {
              const isActive = profile.patientId === data.activePatientId;
              return (
                <li key={profile.patientId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
                  <div className="text-sm text-slate-700">
                    <p className="font-semibold text-slate-900">{profile.fullName}</p>
                    <p>{profile.patientCode ?? "Chưa cấp mã"} · {profile.clinicName} · {relationshipLabels[profile.relationship] ?? profile.relationship}</p>
                  </div>
                  {isActive ? (
                    <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-900 ring-1 ring-emerald-200">Đang dùng</span>
                  ) : (
                    <button type="button" aria-label={`Chuyển sang hồ sơ ${profile.fullName}`}
                      className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                      disabled={Boolean(busy)} onClick={() => void switchProfile(profile)}>
                      {busy === profile.patientId ? "Đang chuyển…" : "Chuyển"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className={cardClass}>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Liên kết thêm hồ sơ</h2>
        <p className="mt-2 text-sm text-slate-600">Đã có mã liên kết từ phòng khám cho hồ sơ khác? Nhập mã để thêm hồ sơ vào tài khoản.</p>
        <Link href="/portal/account?addProfile=1" className="mt-3 inline-flex min-h-11 items-center font-semibold text-teal-800 underline">
          Liên kết thêm hồ sơ bằng mã
        </Link>
        <div className="mt-5 border-t border-slate-200 pt-5">
          <button type="button" onClick={() => void logout()} disabled={Boolean(busy)}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            {busy === "logout" ? "Đang đăng xuất…" : "Đăng xuất"}
          </button>
        </div>
      </section>
    </div>
  );
}
