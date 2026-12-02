import type { NextRequest } from "next/server";
import { portalBackend, portalProblem, portalSessionResponse, sameOrigin } from "@/lib/portal-server";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const body = await request.json().catch(() => null);
  if ((body?.operation !== "login" && body?.operation !== "register") ||
      typeof body.email !== "string" || body.email.length > 254 ||
      typeof body.password !== "string" || body.password.length > 128 ||
      (body.operation === "register" && (typeof body.fullName !== "string" || body.fullName.length > 150 ||
        typeof body.confirmPassword !== "string" || body.confirmPassword !== body.password))) {
    return portalProblem(400, "Kiểm tra email, họ tên và mật khẩu xác nhận.");
  }
  try {
    return await portalSessionResponse(await portalBackend("auth/email/" + body.operation, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: body.email, password: body.password,
        ...(body.operation === "register" ? { fullName: body.fullName, confirmPassword: body.confirmPassword } : {}),
      }),
    }));
  } catch {
    return portalProblem(503, "Chưa thể kết nối phòng khám. Vui lòng thử lại.");
  }
}
