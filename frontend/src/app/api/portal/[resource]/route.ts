import type { NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, profileIdFrom, sameOrigin, writePortalCookie, writeProfileCookie } from "@/lib/portal-server";

const queryParams = new Map([
  ["me", []],
  ["profiles", []],
  ["clinics", []],
  ["doctors", ["clinicId"]],
  ["availability", ["doctorId", "date", "clinicId"]],
  ["appointments", ["page"]],
  ["prescriptions", ["page"]],
  ["invoices", ["page"]],
  ["medical-history", []],
  ["odontogram", []],
  ["treatment-plans", []],
  ["treatment-progress", []]
]);

type Context = { params: Promise<{ resource: string }> };

async function forward(request: NextRequest, resource: string, body?: string) {
  const token = request.cookies.get(PORTAL_COOKIE)?.value;
  if (!token) return portalProblem(401, "Phiên cổng bệnh nhân đã hết hiệu lực.");

  const params = new URLSearchParams();
  for (const name of queryParams.get(resource) ?? []) {
    const value = request.nextUrl.searchParams.get(name);
    if (value !== null) params.set(name, value);
  }
  const patientId = profileIdFrom(request);
  try {
    const upstream = await portalBackend(`${resource}?${params}`, {
      method: request.method,
      headers: {
        Authorization: `Portal ${token}`,
        ...(patientId ? { "X-Patient-Id": patientId } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" })
      },
      body
    });
    const response = portalResponse(upstream);
    if (upstream.status === 401) {
      writePortalCookie(response, "", new Date(0));
      writeProfileCookie(response, null);
    }
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}

export async function GET(request: NextRequest, context: Context) {
  const { resource } = await context.params;
  if (!queryParams.has(resource)) return portalProblem(404, "Không tìm thấy dữ liệu.");
  return forward(request, resource);
}

export async function POST(request: NextRequest, context: Context) {
  const { resource } = await context.params;
  if (resource !== "appointments") return portalProblem(405, "Thao tác không được hỗ trợ.");
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");

  const booking = await request.json().catch(() => null);
  if (typeof booking?.doctorId !== "string" || typeof booking.startsAt !== "string" ||
      (booking.reason != null && (typeof booking.reason !== "string" || booking.reason.length > 500))) {
    return portalProblem(400, "Chọn bác sĩ, khung giờ và nhập lý do khám tối đa 500 ký tự.");
  }
  return forward(request, resource, JSON.stringify({
    doctorId: booking.doctorId,
    startsAt: booking.startsAt,
    reason: booking.reason
  }));
}
