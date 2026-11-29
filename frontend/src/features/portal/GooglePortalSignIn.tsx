"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { requestPortal } from "@/lib/portal-client";

type Challenge = { clientId: string; nonce: string };
type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    nonce: string;
    auto_select: boolean;
    callback: (result: { credential?: string }) => void;
  }): void;
  renderButton(parent: HTMLElement, options: {
    type: "standard";
    theme: "outline";
    size: "large";
    text: "signin_with" | "continue_with";
    locale: string;
  }): void;
};

export function useGooglePortalEnabled() {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => {
    const controller = new AbortController();
    void requestPortal<{ enabled: boolean }>("google", { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setEnabled(data.enabled);
      }).catch(() => {
        if (!controller.signal.aborted) setEnabled(false);
      });
    return () => controller.abort();
  }, []);
  return enabled;
}

async function googleRequest<T>(operation: "challenge" | "link" | "session", credential?: string, signal?: AbortSignal) {
  return requestPortal<T>("google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, credential }),
    signal
  });
}

export function GooglePortalSignIn({ link = false }: { link?: boolean }) {
  const mount = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [challenge, setChallenge] = useState<Challenge>();
  const [scriptReady, setScriptReady] = useState(false);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void googleRequest<Challenge>("challenge", undefined, controller.signal).then((value) => {
      if (!controller.signal.aborted) setChallenge(value);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Không thể mở xác thực Google.");
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!challenge || !scriptReady || !mount.current) return;
    const identity = (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
    if (!identity) return;

    const element = mount.current;
    const controller = new AbortController();
    let submitted = false;
    identity.initialize({
      client_id: challenge.clientId,
      nonce: challenge.nonce,
      auto_select: false,
      callback: async ({ credential }) => {
        if (controller.signal.aborted || submitted) return;
        if (!credential) {
          setError("Chưa nhận được mã xác thực Google. Vui lòng thử lại.");
          return;
        }
        submitted = true;
        setVerifying(true);
        try {
          await googleRequest<void>(link ? "link" : "session", credential, controller.signal);
          if (!controller.signal.aborted) window.location.replace("/portal/dashboard");
        } catch (cause) {
          if (!controller.signal.aborted) {
            setVerifying(false);
            setError(cause instanceof Error ? cause.message : "Không thể xác thực Google.");
          }
        }
      }
    });
    identity.renderButton(element, { type: "standard", theme: "outline", size: "large",
      text: link ? "continue_with" : "signin_with", locale: "vi" });
    return () => {
      controller.abort();
      element.replaceChildren();
    };
  }, [challenge, link, scriptReady]);

  return (
    <div className="space-y-2">
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
        onReady={() => {
          const google = (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google;
          if (google?.accounts?.id) setScriptReady(true);
          else setScriptFailed(true);
        }}
        onError={() => setScriptFailed(true)} />
      {!scriptFailed && !error && (!challenge || !scriptReady || verifying) &&
        <p className="text-sm text-slate-600" role="status">{verifying ? "Đang xác minh tài khoản Google…" : "Đang tải nút Google…"}</p>}
      <div ref={mount} hidden={Boolean(error) || scriptFailed || verifying} />
      {scriptFailed ? <p className="text-sm text-rose-800" role="alert">Không tải được Google. Hãy tải lại trang hoặc tiếp tục bằng mã phòng khám cấp.</p>
        : error && (
          <div className="space-y-2">
            <p className="text-sm text-rose-800" role="alert">{error}</p>
            <button type="button" className="min-h-11 text-sm font-semibold text-teal-800 underline" onClick={() => {
              setError("");
              setChallenge(undefined);
              setAttempt((value) => value + 1);
            }}>Thử lại với Google</button>
          </div>
        )}
    </div>
  );
}
