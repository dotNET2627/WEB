import { NextResponse, type NextRequest } from "next/server";
import { PORTAL_COOKIE } from "@/lib/portal-auth";
import { portalBackend, portalProblem, portalResponse, portalSessionResponse, sameOrigin } from "@/lib/portal-server";

const challengePattern = /^[A-F0-9]{64}$/;
const headers = { "Content-Type": "application/json" };
const noCache = { "Cache-Control": "private, no-store" };

function cookieFor(linking: boolean) {
  return {
    name: linking ? "dental_otp_link" : "dental_otp_login",
    path: linking ? "/api/portal/otp" : "/api/auth/patient"
  };
}

export async function requestOtp(request: NextRequest, linking = false) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const token = linking ? request.cookies.get(PORTAL_COOKIE)?.value : undefined;
  if (linking && !token) return portalProblem(401, "Hãy mở hồ sơ bằng mã kích hoạt.");
  const data = linking ? null : await request.json().catch(() => null);
  const phoneNumber = typeof data?.phoneNumber === "string" && data.phoneNumber.length <= 40 ? data.phoneNumber : null;
  try {
    const upstream = await portalBackend(linking ? "auth/otp/link/request" : "auth/otp/login/request", {
      method: "POST",
      headers: { ...headers, ...(token ? { Authorization: `Portal ${token}` } : {}) },
      body: linking ? undefined : JSON.stringify({ phoneNumber })
    });
    if (!upstream.ok) return portalResponse(upstream);
    const { challenge, phoneMasked, message, cooldownSeconds } = await upstream.json();
    if (typeof challenge !== "string" || !challengePattern.test(challenge))
      return portalProblem(502, "Chưa thể tạo yêu cầu xác thực.");
    const response = NextResponse.json({ phoneMasked, message, cooldownSeconds }, { headers: noCache });
    const cookie = cookieFor(linking);
    response.cookies.set(cookie.name, challenge, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: cookie.path, maxAge: 300
    });
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}

export async function verifyOtp(request: NextRequest, linking = false) {
  if (!sameOrigin(request)) return portalProblem(403, "Yêu cầu không hợp lệ.");
  const token = linking ? request.cookies.get(PORTAL_COOKIE)?.value : undefined;
  if (linking && !token) return portalProblem(401, "Hãy mở hồ sơ bằng mã kích hoạt.");

  const cookie = cookieFor(linking);
  const challenge = request.cookies.get(cookie.name)?.value;
  const data = await request.json().catch(() => null);
  if (!challenge || !challengePattern.test(challenge) || typeof data?.otp !== "string" || !/^\d{6}$/.test(data.otp))
    return portalProblem(401, "Mã xác thực không hợp lệ hoặc đã hết hạn.");
  try {
    const upstream = await portalBackend(linking ? "auth/otp/link/verify" : "auth/otp/login/verify", {
      method: "POST",
      headers: { ...headers, ...(token ? { Authorization: `Portal ${token}` } : {}) },
      body: JSON.stringify({ challenge, otp: data.otp })
    });
    if (!upstream.ok) return portalResponse(upstream);
    const response = linking ? portalResponse(upstream) : await portalSessionResponse(upstream);
    response.cookies.set(cookie.name, "", { path: cookie.path, maxAge: 0 });
    return response;
  } catch {
    return portalProblem(503, "Không thể kết nối phòng khám. Hãy thử lại.");
  }
}
