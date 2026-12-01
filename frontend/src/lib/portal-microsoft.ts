import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { portalAccountPath, portalAuthPath, portalDestination, type PortalAuthMode } from "./portal-auth";

export const microsoftAuthority = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
export const microsoftCallbackPath = "/api/portal/microsoft/callback";
const production = process.env.NODE_ENV === "production";
const microsoftFlowCookie = production ? "__Host-dental_microsoft_flow" : "dental_microsoft_flow";

const cookieOptions = {
  httpOnly: true,
  secure: production,
  sameSite: "lax",
  path: production ? "/" : "/api/portal/microsoft",
} as const;

type MicrosoftFlow = {
  state: string;
  verifier: string;
  nonce: string;
  mode: PortalAuthMode;
  returnUrl: string;
};

export function microsoftSettings() {
  const clientId = process.env.PATIENT_MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.PATIENT_MICROSOFT_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function publicPortalUrl(request: NextRequest, path: string) {
  return new URL(path, process.env.PORTAL_ORIGIN || request.nextUrl.origin);
}

export function readMicrosoftFlow(request: NextRequest): MicrosoftFlow | null {
  try {
    const data = JSON.parse(request.cookies.get(microsoftFlowCookie)?.value ?? "");
    if (typeof data.state !== "string" || typeof data.verifier !== "string" || typeof data.nonce !== "string" ||
        !/^[\w-]{43}$/.test(data.state) || !/^[\w-]{43}$/.test(data.verifier) ||
        !/^[0-9A-F]{64}$/.test(data.nonce) || (data.mode !== "login" && data.mode !== "register"))
      return null;
    return { state: data.state, verifier: data.verifier, nonce: data.nonce, mode: data.mode, returnUrl: portalDestination(data.returnUrl) };
  } catch {
    return null;
  }
}

export function writeMicrosoftFlow(response: NextResponse, flow?: MicrosoftFlow) {
  response.cookies.set(microsoftFlowCookie, flow ? JSON.stringify(flow) : "", {
    ...cookieOptions, maxAge: flow ? 300 : 0,
  });
}

export function privateRedirect(url: URL) {
  return NextResponse.redirect(url, {
    status: 303,
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}

export function microsoftResult(request: NextRequest, mode: PortalAuthMode, returnUrl: unknown, error?: string) {
  const path = error ? portalAuthPath(mode, returnUrl) : portalAccountPath(returnUrl);
  const url = publicPortalUrl(request, path);
  if (error) url.searchParams.set("error", error);
  return privateRedirect(url);
}
