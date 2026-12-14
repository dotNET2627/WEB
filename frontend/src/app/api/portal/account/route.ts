import type { NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, writePortalCookie, writeProfileCookie } from "@/lib/portal-server";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(PORTAL_COOKIE)?.value;
  if (!token) return portalProblem(401, "Phiên cổng bệnh nhân đã hết hiệu lực.");
  try {
    const upstream = await portalBackend("auth/account", { headers: { Authorization: "Portal " + token } });
    const response = portalResponse(upstream);
    if (upstream.status === 401) { writePortalCookie(response, "", new Date(0)); writeProfileCookie(response, null); }
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}
