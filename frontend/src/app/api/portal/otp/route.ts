import { portalBackend, portalProblem, portalResponse } from "@/lib/portal-server";

export async function GET() {
  try {
    return portalResponse(await portalBackend("auth/otp/config"));
  } catch {
    return portalProblem(503, "Không thể kiểm tra kết nối OTP.");
  }
}
