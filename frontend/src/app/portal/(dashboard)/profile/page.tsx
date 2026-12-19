"use client";

import Link from "next/link";
import { useState } from "react";
import { Building2, Link2, LogOut, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";
import { usePortalData } from "@/features/portal/PortalRecords";
import type { PortalProfileSummary, PortalProfiles, Profile } from "@/features/portal/portal-types";
import { EmptyState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";
import {
  portalCardPadded,
  portalPrimaryButton,
  portalSecondaryButton,
  portalSubtext,
  PortalPageHeader,
  PortalSectionHeading,
  BranchTag,
  VerificationBadge,
} from "@/components/portal/portal-ui";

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
  const currentClinic = active?.clinicName ?? me?.data?.clinicName;
  const clinics = [...new Set([
    ...(me?.data?.clinics ?? []).filter((clinic) => clinic.joined).map((clinic) => clinic.name),
    ...list.map((profile) => profile.clinicName),
  ].filter(Boolean))];

  return (
    <div className="space-y-6">
      <PortalPageHeader
        eyebrow="Cổng bệnh nhân"
        title="Tài khoản"
        description="Quản lý người được khám, chi nhánh đã khám và cách đăng nhập vào cổng."
      />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <section className={portalCardPadded}>
        <PortalSectionHeading icon={UserRound} title="Người khám hiện tại" />
        {currentName ? (
          <>
            <dl className="mt-4 grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <dt className="text-xs font-medium text-slate-500">Họ tên</dt>
                <dd className="mt-1.5 flex items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand" aria-hidden="true">
                    {currentName.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 truncate font-semibold text-slate-900">{currentName}</span>
                </dd>
              </div>
              {currentClinic && (
                <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <dt className="text-xs font-medium text-slate-500">Chi nhánh</dt>
                  <dd className="mt-1.5"><BranchTag name={currentClinic} /></dd>
                </div>
              )}
              {active && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <dt className="text-xs font-medium text-slate-500">Quan hệ</dt>
                  <dd className="mt-1 font-medium text-slate-900">{relationshipLabels[active.relationship] ?? "Khác"}</dd>
                </div>
              )}
              {me?.data?.verificationStatus && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <dt className="text-xs font-medium text-slate-500">Trạng thái hồ sơ</dt>
                  <dd className="mt-1"><VerificationBadge status={me.data.verificationStatus} /></dd>
                </div>
              )}
            </dl>
          </>
        ) : (
          <p className={portalSubtext}>Chưa chọn hồ sơ. Hãy chọn hồ sơ bên dưới để tiếp tục.</p>
        )}
      </section>

      {list.length > 1 && (
        <section className={portalCardPadded}>
          <PortalSectionHeading icon={UsersRound} title="Chuyển hồ sơ" description="Chọn người được khám hoặc hồ sơ tại chi nhánh khác." />
          <ul className="mt-4 space-y-3">
            {list.map((profile) => {
              const isActive = profile.patientId === data.activePatientId;
              return (
                <li key={profile.patientId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                  <div className="min-w-0 text-sm text-slate-700">
                    <p className="font-semibold text-slate-900">{profile.fullName}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2">
                      <span>{profile.clinicName}</span>
                      <span className="text-slate-400">·</span>
                      <span>{relationshipLabels[profile.relationship] ?? "Khác"}</span>
                    </p>
                  </div>
                  {isActive ? (
                    <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-900 ring-1 ring-emerald-200">Đang dùng</span>
                  ) : (
                    <button type="button" aria-label={`Chuyển sang hồ sơ ${profile.fullName}`}
                      className={portalPrimaryButton + " shrink-0"}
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

      {list.length === 0 && <EmptyState message="Tài khoản này chưa liên kết hồ sơ nào." />}

      {clinics.length > 0 && (
        <section className={portalCardPadded}>
          <PortalSectionHeading icon={Building2} title="Chi nhánh đã khám" description="Các chi nhánh bạn đã có hồ sơ bệnh nhân." />
          <ul className="mt-4 flex flex-wrap gap-2">
            {clinics.map((clinic) => <li key={clinic}><BranchTag name={clinic} /></li>)}
          </ul>
          <p className={portalSubtext + " mt-3"}>Bạn có thể đặt lịch tại chi nhánh phù hợp khi tạo hồ sơ mới hoặc liên kết bằng mã chi nhánh cấp.</p>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={portalCardPadded}>
          <PortalSectionHeading icon={Link2} title="Liên kết thêm hồ sơ" />
          <p className={portalSubtext}>Đã có mã liên kết từ phòng khám cho hồ sơ khác? Nhập mã để thêm hồ sơ vào tài khoản.</p>
          <Link href="/portal/account?addProfile=1" className={portalSecondaryButton + " mt-4"}>
            Liên kết thêm hồ sơ bằng mã
          </Link>
        </section>

        <section className={portalCardPadded}>
          <PortalSectionHeading icon={ShieldCheck} title="Bảo mật & đăng nhập" />
          <p className={portalSubtext}>Quản lý cách đăng nhập và bảo vệ quyền truy cập sổ khám của bạn.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/portal/connect-google" className={portalSecondaryButton}>Liên kết Google</Link>
            <Link href="/portal/connect-otp" className={portalSecondaryButton}>Liên kết số điện thoại</Link>
          </div>
          <div className="mt-5 border-t border-slate-100 pt-5">
            <button type="button" onClick={() => void logout()} disabled={Boolean(busy)}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60">
              <LogOut size={16} aria-hidden="true" />
              {busy === "logout" ? "Đang đăng xuất…" : "Đăng xuất"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
