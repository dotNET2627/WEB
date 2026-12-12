import type { NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, sameOrigin, writePortalCookie } from "@/lib/portal-server";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const token = request.cookies.get(PORTAL_COOKIE)?.value;
  if (!token) return portalProblem(401, "Phiên cổng bệnh nhân đã hết hiệu lực.");
  const body = await request.json().catch(() => null);
  const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
  const phoneNumber = typeof body?.phoneNumber === "string" ? body.phoneNumber.trim() : "";
  const dateOfBirth = body?.dateOfBirth ?? null;
  const validDate = dateOfBirth == null || (typeof dateOfBirth === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) &&
    !Number.isNaN(Date.parse(`${dateOfBirth}T00:00:00Z`)) &&
    new Date(`${dateOfBirth}T00:00:00Z`).toISOString().startsWith(dateOfBirth));
  if (typeof body?.clinicId !== "string" || !GUID.test(body.clinicId) ||
      fullName.length === 0 || fullName.length > 200 ||
      phoneNumber.length === 0 || phoneNumber.length > 40 ||
      !validDate || body.consent !== true) {
    return portalProblem(400, "Kiểm tra họ tên, số điện thoại, ngày sinh và đồng ý điều khoản.");
  }
  try {
    const upstream = await portalBackend("auth/profile", {
      method: "POST",
      headers: { Authorization: `Portal ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        clinicId: body.clinicId,
        fullName,
        phoneNumber,
        dateOfBirth,
        consent: true
      })
    });
    const response = portalResponse(upstream);
    if (upstream.status === 401) writePortalCookie(response, "", new Date(0));
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}
