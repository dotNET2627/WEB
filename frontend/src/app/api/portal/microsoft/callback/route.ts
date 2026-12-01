import type { NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalSessionResponse } from "@/lib/portal-server";
import { microsoftAuthority, microsoftCallbackPath, microsoftResult, microsoftSettings, publicPortalUrl, readMicrosoftFlow, writeMicrosoftFlow } from "@/lib/portal-microsoft";

export async function GET(request: NextRequest) {
  const flow = readMicrosoftFlow(request);
  const params = request.nextUrl.searchParams;
  if (!flow || flow.state !== params.get("state"))
    return microsoftResult(request, "login", undefined, "microsoft_failed");

  const finish = (error?: string) => {
    const response = microsoftResult(request, flow.mode, flow.returnUrl, error);
    writeMicrosoftFlow(response);
    return response;
  };

  const code = params.get("code");
  if (params.has("error") || !code || code.length > 8192) return finish("microsoft_failed");
  const settings = microsoftSettings();
  if (!settings) return finish("microsoft_unavailable");

  try {
    const confirmation = await fetch(microsoftAuthority + "/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        code,
        code_verifier: flow.verifier,
        redirect_uri: publicPortalUrl(request, microsoftCallbackPath).href,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!confirmation.ok) return finish("microsoft_failed");
    const { id_token: credential } = await confirmation.json();
    if (typeof credential !== "string" || credential.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential))
      return finish("microsoft_failed");

    const session = await portalBackend("auth/microsoft/" + (flow.mode === "register" ? "register" : "session"), {
      method: "POST",
      headers: { Authorization: "Microsoft " + credential, "Content-Type": "application/json" },
      body: JSON.stringify({ nonce: flow.nonce }),
    });
    if (!session.ok) {
      const error = await session.json().catch(() => null);
      return finish(error?.title === "portal.account_not_registered" ? "account_not_registered" : "microsoft_failed");
    }
    const cookie = (await portalSessionResponse(session)).cookies.get(PORTAL_COOKIE);
    if (!cookie) return finish("microsoft_failed");
    const response = finish();
    response.cookies.set(cookie);
    return response;
  } catch {
    return finish("microsoft_unavailable");
  }
}
