import type { NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, sameOrigin } from "@/lib/portal-server";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const token = request.cookies.get(PORTAL_COOKIE)?.value;
  if (!token) return portalProblem(401, "Vui lòng đăng nhập lại.");
  const body = await request.json().catch(() => null);
  if (typeof body?.email !== "string" || !body.email.trim() || body.email.length > 254)
    return portalProblem(400, "Nhập địa chỉ email của tài khoản.");
  try {
    return portalResponse(await portalBackend("auth/email/code", {
      method: "POST",
      headers: { Authorization: "Portal " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ email: body.email.trim() }),
    }));
  } catch {
    return portalProblem(503, "Chưa thể kết nối phòng khám. Vui lòng thử lại.");
  }
}
