import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { portalDestination } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, sameOrigin } from "@/lib/portal-server";
import { microsoftAuthority, microsoftCallbackPath, microsoftResult, microsoftSettings, privateRedirect, publicPortalUrl, writeMicrosoftFlow } from "@/lib/portal-microsoft";

export async function GET() {
  if (!microsoftSettings()) {
    return NextResponse.json({ enabled: false }, { headers: { "Cache-Control": "private, no-store" } });
  }
  try {
    return portalResponse(await portalBackend("auth/microsoft/config"));
  } catch {
    return portalProblem(503, "Không thể kiểm tra kết nối Microsoft.");
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const form = await request.formData().catch(() => null);
  const mode = form?.get("mode") === "register" ? "register" : "login";
  const returnUrl = portalDestination(form?.get("returnUrl"));
  const failed = () => microsoftResult(request, mode, returnUrl, "microsoft_unavailable");
  const settings = microsoftSettings();
  if (!settings) return failed();

  try {
    const challenge = await portalBackend("auth/microsoft/challenge", { method: "POST" });
    if (!challenge.ok) return failed();
    const { clientId, nonce } = await challenge.json();
    if (clientId !== settings.clientId || typeof nonce !== "string" || !/^[A-F0-9]{64}$/.test(nonce))
      return failed();

    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const authorization = new URL(microsoftAuthority + "/authorize");
    authorization.search = new URLSearchParams({
      client_id: settings.clientId,
      redirect_uri: publicPortalUrl(request, microsoftCallbackPath).href,
      response_type: "code",
      response_mode: "query",
      prompt: "select_account",
      scope: "openid",
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    }).toString();

    const response = privateRedirect(authorization);
    writeMicrosoftFlow(response, { state, verifier, nonce, mode, returnUrl });
    return response;
  } catch {
    return failed();
  }
}
