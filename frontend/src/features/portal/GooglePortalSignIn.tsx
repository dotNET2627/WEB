"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { ProviderIcon } from "./ProviderIcon";
import { portalDestination } from "@/lib/portal-auth";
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
    text: "signin_with" | "continue_with" | "signup_with";
    locale: string;
    width: string;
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

async function googleRequest<T>(operation: "challenge" | "link" | "session" | "register", credential?: string, signal?: AbortSignal) {
  return requestPortal<T>("google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, credential }),
    signal
  });
}

export function GooglePortalSignIn({ mode = "login", returnUrl }: {
  mode?: "login" | "register" | "link"; returnUrl?: string;
}) {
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
          await googleRequest<void>(mode === "login" ? "session" : mode, credential, controller.signal);
          if (!controller.signal.aborted) window.location.replace(portalDestination(returnUrl));
        } catch (cause) {
          if (!controller.signal.aborted) {
            setVerifying(false);
            setError(cause instanceof Error ? cause.message : "Không thể xác thực Google.");
          }
        }
      }
    });
    let renderedWidth = 0;
    function renderButton() {
      const width = Math.min(400, Math.floor(element.getBoundingClientRect().width));
      if (width <= 0 || width === renderedWidth) return;
      renderedWidth = width;
      element.replaceChildren();
      identity!.renderButton(element, { type: "standard", theme: "outline", size: "large",
        text: mode === "login" ? "signin_with" : mode === "register" ? "signup_with" : "continue_with",
        locale: "vi", width: String(width) });
    }
    renderButton();
    const observer = new ResizeObserver(renderButton);
    observer.observe(element);
    return () => {
      observer.disconnect();
      controller.abort();
      element.replaceChildren();
    };
  }, [challenge, mode, returnUrl, scriptReady]);

  function retryGoogle() {
    if (scriptFailed) {
      window.location.reload();
      return;
    }
    setError("");
    setChallenge(undefined);
    setAttempt((value) => value + 1);
  }

  return (
    <div className="w-full max-w-[400px] space-y-2">
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
        onReady={() => {
          const google = (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google;
          if (google?.accounts?.id) setScriptReady(true);
          else setScriptFailed(true);
        }}
        onError={() => setScriptFailed(true)} />
      {(!challenge || !scriptReady || verifying || scriptFailed || error) && (
        <button type="button" className="ui-button w-full" disabled={verifying}
          aria-busy={!error && !scriptFailed && (!challenge || !scriptReady || verifying) || undefined}
          onClick={retryGoogle}>
          <ProviderIcon />{mode === "register" ? "Đăng ký bằng Google" : "Đăng nhập bằng Google"}
        </button>
      )}
      {!scriptFailed && !error && (!challenge || !scriptReady || verifying) &&
        <p className="text-sm text-slate-600" role="status">{verifying ? "Đang xác minh tài khoản Google…" : "Đang tải nút Google…"}</p>}
      <div ref={mount} className="google-provider-button w-full" hidden={Boolean(error) || scriptFailed || verifying} />
      {scriptFailed ? <p className="text-sm text-rose-800" role="alert">Không tải được Google. Hãy tải lại trang hoặc dùng email và mật khẩu.</p>
        : error && (
          <p className="text-sm text-rose-800" role="alert">{error}</p>
        )}
    </div>
  );
}
