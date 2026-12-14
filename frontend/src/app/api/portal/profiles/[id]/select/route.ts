import type { NextRequest } from "next/server";
import { PORTAL_COOKIE, PORTAL_GUID } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, sameOrigin, writePortalCookie, writeProfileCookie } from "@/lib/portal-server";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const { id } = await context.params;
  if (!PORTAL_GUID.test(id)) return portalProblem(400, "Hồ sơ không hợp lệ.");
  const token = request.cookies.get(PORTAL_COOKIE)?.value;
  if (!token) return portalProblem(401, "Phiên cổng bệnh nhân đã hết hiệu lực.");
  try {
    const upstream = await portalBackend(`profiles/${id}/select`, {
      method: "POST",
      headers: { Authorization: `Portal ${token}` }
    });
    const response = portalResponse(upstream);
    if (upstream.ok) writeProfileCookie(response, id);
    if (upstream.status === 401) {
      writePortalCookie(response, "", new Date(0));
      writeProfileCookie(response, null);
    }
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}
