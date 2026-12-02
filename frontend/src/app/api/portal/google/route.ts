import { NextResponse, type NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, portalSessionResponse, sameOrigin } from "@/lib/portal-server";

const nonceCookie = "dental_google_nonce";
const noncePath = "/api/portal/google";
const validNonce = /^[A-F0-9]{64}$/;

export async function GET() {
  try {
    return portalResponse(await portalBackend("auth/google/config"));
  } catch {
    return portalProblem(503, "Không thể kiểm tra kết nối Google.");
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const body = await request.json().catch(() => null);
  try {
    if (body?.operation === "challenge") {
      const upstream = await portalBackend("auth/google/challenge", { method: "POST" });
      if (!upstream.ok) return portalResponse(upstream);
      const { clientId, nonce } = await upstream.json();
      if (typeof clientId !== "string" || typeof nonce !== "string" || !validNonce.test(nonce)) {
        return portalProblem(502, "Không thể tạo phiên xác thực Google.");
      }
      const response = NextResponse.json({ clientId, nonce }, { headers: { "Cache-Control": "private, no-store" } });
      response.cookies.set(nonceCookie, nonce, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: noncePath,
        maxAge: 300
      });
      return response;
    }

    const operation = body?.operation;
    const credential = body?.credential;
    if ((operation !== "session" && operation !== "register" && operation !== "link") ||
        typeof credential !== "string" || credential.length > 8192 ||
        !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential)) {
      return portalProblem(400, "Yêu cầu xác thực Google không hợp lệ.");
    }

    const nonce = request.cookies.get(nonceCookie)?.value;
    if (!nonce || !validNonce.test(nonce)) return portalProblem(401, "Phiên xác thực Google đã hết hạn. Vui lòng thử lại.");

    const portalToken = operation === "link" ? request.cookies.get(PORTAL_COOKIE)?.value : undefined;
    if (operation === "link" && !portalToken) return portalProblem(401, "Hãy mở hồ sơ bằng mã kích hoạt trước khi liên kết.");

    const upstream = await portalBackend(`auth/google/${operation}`, {
      method: "POST",
      headers: { Authorization: `Google ${credential}`, "Content-Type": "application/json" },
      body: JSON.stringify({ nonce, portalToken })
    });
    const response = operation === "link" ? portalResponse(upstream) : await portalSessionResponse(upstream);
    response.cookies.set(nonceCookie, "", { path: noncePath, maxAge: 0 });
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}
