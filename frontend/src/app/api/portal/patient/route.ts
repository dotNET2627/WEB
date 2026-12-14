import type { NextRequest } from "next/server";
import { portalBackend, portalProblem, portalResponse, portalSessionResponse, sameOrigin } from "@/lib/portal-server";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const body = await request.json().catch(() => null);
  if (!["lookup", "send", "verify", "skip"].includes(body?.action) ||
      typeof body.patientCode !== "string" || body.patientCode.length > 50 ||
      typeof body.birthDate !== "string" || body.birthDate.length > 10)
    return portalProblem(400, "Kiểm tra mã bệnh nhân và ngày sinh.");
  const { action, patientCode, birthDate, email, code } = body;
  try {
    const upstream = await portalBackend("auth/patient", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, patientCode, birthDate, email, code }),
    });
    if (upstream.status === 429) return portalProblem(429, "Bạn đã thử quá nhiều lần. Vui lòng đợi một phút.");
    return action === "verify" || action === "skip" ? portalSessionResponse(upstream) : portalResponse(upstream);
  } catch {
    return portalProblem(503, "Chưa thể kết nối phòng khám. Vui lòng thử lại.");
  }
}
