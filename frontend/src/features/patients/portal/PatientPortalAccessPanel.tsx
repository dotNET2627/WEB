"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { apiClient } from "@/lib/api-client";
import { dateTime } from "@/features/portal/portal-types";

type AccessState = { inviteExpiresAt: string | null; emailApprovalUntil?: string | null; sessionExpiresAt: string | null; emailLinked: boolean; googleLinked: boolean; otpLinked: boolean };
type Invitation = { code: string; expiresAt: string };

const empty: AccessState = { inviteExpiresAt: null, sessionExpiresAt: null, emailLinked: false, googleLinked: false, otpLinked: false };
const action = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--color-border)] px-4 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50";

export function PatientPortalAccessPanel({ patientId, initialEmail }: { patientId: string; initialEmail?: string | null }) {
  const endpoint = `/api/v1/patients/${patientId}/portal-access`;
  const [access, setAccess] = useState<AccessState>();
  const [invite, setInvite] = useState<Invitation>();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<"issue" | "email" | "revoke" | null>(null);
  const [email, setEmail] = useState(initialEmail ?? "");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void apiClient.get<AccessState>(endpoint, { signal: controller.signal })
      .then((state) => {
        if (!controller.signal.aborted) setAccess(state);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Chưa thể tải quyền truy cập.");
      });
    return () => controller.abort();
  }, [endpoint, attempt]);

  const changeAccess = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (confirm === "issue") {
        const next = await apiClient.post<Invitation, never>(endpoint + "/invite");
        setInvite(next);
        setLink(`${window.location.origin}/portal/activate#code=${encodeURIComponent(next.code)}`);
        setAccess((current) => ({ ...(current ?? empty), inviteExpiresAt: next.expiresAt, emailApprovalUntil: null }));
      } else if (confirm === "email") {
        await apiClient.post<void, { email: string }>(endpoint + "/email", { email: email.trim() });
        setEmail("");
        setInvite(undefined);
        setLink("");
        setNotice("Đã xác nhận email. Trong 24 giờ tới, bệnh nhân có thể bấm Lấy mã tại Sổ khám.");
        setAttempt((count) => count + 1);
      } else if (confirm === "revoke") {
        await apiClient.delete(endpoint);
        setInvite(undefined);
        setLink("");
        setAccess(empty);
        setNotice("Đã thu hồi quyền truy cập cổng bệnh nhân.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể cập nhật quyền truy cập.");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const issuance = confirm === "issue";
  const approving = confirm === "email";

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--color-border)] bg-white p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">Quyền truy cập cổng bệnh nhân</h2>
        <p className="mt-1.5 text-sm text-[var(--color-text-muted)]">Xác minh danh tính của bệnh nhân trước khi cấp mã. Trao mã hoặc liên kết trực tiếp cho đúng người.</p>
      </div>
      {!access && !error && <p role="status" className="text-sm">Đang tải quyền truy cập…</p>}
      {access && (
        <>
          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="font-semibold">Hạn mã kích hoạt</dt>
              <dd className="mt-1 text-slate-700">{access.inviteExpiresAt ? dateTime.format(new Date(access.inviteExpiresAt)) : "Chưa có mã"}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="font-semibold">Hạn phiên mở bằng mã hoặc OTP</dt>
              <dd className="mt-1 text-slate-700">{access.sessionExpiresAt ? dateTime.format(new Date(access.sessionExpiresAt)) : "Chưa có phiên"}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="font-semibold">Tài khoản email</dt>
              <dd className="mt-1 text-slate-700">{access.emailLinked ? "Đã liên kết" : "Chưa liên kết"}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="font-semibold">Tài khoản Google</dt>
              <dd className="mt-1 text-slate-700">{access.googleLinked ? "Đã liên kết" : "Chưa liên kết"}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <dt className="font-semibold">Đăng nhập OTP</dt>
              <dd className="mt-1 text-slate-700">{access.otpLinked ? "Đã liên kết" : "Chưa liên kết"}</dd>
            </div>
          </dl>
          <form className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm" onSubmit={(event) => {
            event.preventDefault();
            if (!busy) setConfirm("email");
          }}>
            <label htmlFor="approved-email" className="block font-semibold">Email nhận mã liên kết hồ sơ</label>
            <div className="flex flex-wrap gap-2">
              <input id="approved-email" className="ui-field min-w-0 flex-[1_1_15rem]" type="email" required
                value={email} maxLength={254} autoComplete="off" disabled={busy} onChange={(e) => setEmail(e.target.value)}
                placeholder="Email đăng nhập của bệnh nhân" />
              <button className={action + " bg-white text-teal-800"} disabled={busy} type="submit">Xác nhận email</button>
            </div>
            <p className="text-slate-600">{access.emailApprovalUntil
              ? "Hạn lấy mã qua email " + dateTime.format(new Date(access.emailApprovalUntil))
              : "Sau khi xác nhận, bệnh nhân có 24 giờ để tự lấy mã qua email."}</p>
          </form>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={action} disabled={busy} onClick={() => setConfirm("issue")}>Cấp mã kích hoạt</button>
            <button type="button" className={action + " text-rose-800"} disabled={busy || (!access.emailApprovalUntil && !access.inviteExpiresAt && !access.sessionExpiresAt && !access.emailLinked && !access.googleLinked && !access.otpLinked)}
              onClick={() => setConfirm("revoke")}>Thu hồi quyền truy cập</button>
            <button type="button" className={action} disabled={busy} onClick={() => {
              setError("");
              setAttempt((count) => count + 1);
            }}>Cập nhật trạng thái</button>
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      {error && !access && <button type="button" className={action} onClick={() => {
        setError("");
        setAttempt((count) => count + 1);
      }}>Tải lại</button>}
      {invite && (
        <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-950">
          <p>Mã dùng một lần, hết hạn lúc <time dateTime={invite.expiresAt} className="font-semibold">{dateTime.format(new Date(invite.expiresAt))}</time>.</p>
          <label className="block font-medium">Liên kết kích hoạt
            <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} className="mt-1 w-full rounded-lg border border-teal-300 bg-white px-3 py-2 font-mono" />
          </label>
          <div className="flex flex-wrap gap-2">
            {[[link, "Sao chép liên kết"], [invite.code, "Sao chép mã"]].map(([value, label]) => (
              <button key={label} type="button" className={action + " bg-white"} onClick={async () => {
                try {
                  await navigator.clipboard.writeText(value);
                  setNotice("Đã sao chép.");
                } catch {
                  setNotice("Hãy chọn và sao chép liên kết trong ô phía trên.");
                }
              }}><Copy size={16} aria-hidden="true" />{label}</button>
            ))}
          </div>
        </div>
      )}
      {notice && <p className="text-sm text-teal-800" role="status">{notice}</p>}
      <ConfirmDialog isOpen={confirm !== null} isLoading={busy} onClose={() => setConfirm(null)} onConfirm={changeAccess}
        title={approving ? "Xác nhận email nhận mã" : issuance ? "Cấp mã kích hoạt" : "Thu hồi quyền truy cập"} isDestructive={confirm === "revoke"}
        description={approving
          ? `Bạn đã kiểm tra danh tính và địa chỉ ${email.trim()} của bệnh nhân? Xác nhận sẽ thay thế mã và địa chỉ nhận mã trước đó.`
          : issuance
          ? "Xác nhận bạn đã kiểm tra danh tính của người nhận. Cấp mã mới sẽ hủy mã cũ và quyền lấy mã qua email."
          : "Mã kích hoạt, phiên và các liên kết đăng nhập hiện tại sẽ mất hiệu lực ngay."}
        confirmLabel={approving ? "Đã xác minh email" : issuance ? "Đã xác minh, cấp mã" : "Thu hồi"} />
    </section>
  );
}
