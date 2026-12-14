import type { NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, portalSessionResponse, sameOrigin, writePortalCookie, writeProfileCookie } from "@/lib/portal-server";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const body = await request.json().catch(() => null);
  if (typeof body?.code !== "string" ||
      (!/^[0-9a-f]{64}$/i.test(body.code) && !(body.linkAccount === true && /^[0-9a-f]{12}$/i.test(body.code)))) {
    return portalProblem(400, body?.linkAccount ? "Nhập mã 12 ký tự trong email hoặc mã 64 ký tự do phòng khám cấp."
      : "Nhập mã kích hoạt gồm 64 ký tự do phòng khám cấp.");
  }
  try {
    const token = request.cookies.get(PORTAL_COOKIE)?.value;
    const upstream = await portalBackend("auth/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Portal ${token}` } : {}) },
      body: JSON.stringify({ code: body.code, linkGoogle: body.linkGoogle === true, linkOtp: body.linkOtp === true, linkAccount: body.linkAccount === true })
    });
    return upstream.status === 204 ? portalResponse(upstream) : await portalSessionResponse(upstream);
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const token = request.cookies.get(PORTAL_COOKIE)?.value;
  try {
    if (token) {
      const upstream = await portalBackend("auth/session", {
        method: "DELETE",
        headers: { Authorization: `Portal ${token}` }
      });
      if (!upstream.ok) return portalResponse(upstream);
    }
    const response = portalResponse(new Response(null, { status: 204 }));
    writePortalCookie(response, "", new Date(0));
    writeProfileCookie(response, null);
    return response;
  } catch {
    return portalProblem(503, "Chưa thể đăng xuất. Hãy thử lại.");
  }
}
