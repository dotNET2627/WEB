import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { PORTAL_COOKIE, PORTAL_GUID, PORTAL_PROFILE_COOKIE } from "@/lib/portal-auth";

const headers = { "Cache-Control": "private, no-store" };

export function portalProblem(status: number, detail: string) {
  return NextResponse.json({ detail }, { status, headers });
}

export function sameOrigin(request: NextRequest) {
  return request.headers.get("origin") === (process.env.PORTAL_ORIGIN || request.nextUrl.origin);
}

export async function portalBackend(path: string, init?: RequestInit) {
  const api = (process.env.PORTAL_API_BASE_URL?.trim() || env.apiBaseUrl).replace(/\/$/, "");
  return fetch(`${api}/api/v1/portal/${path}`, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000)
  });
}

export function portalResponse(upstream: Response) {
  const contentType = upstream.headers.get("content-type");
  const response = new NextResponse(upstream.body, {
    status: upstream.status,
    headers: { ...headers, ...(contentType ? { "Content-Type": contentType } : {}) }
  });
  return response;
}

export function writePortalCookie(response: NextResponse, token: string, expires: Date) {
  response.cookies.set(PORTAL_COOKIE, token, {
    httpOnly: true,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires
  });
}

// Hồ sơ đang chọn: backend chỉ đọc gợi ý qua header X-Patient-Id, proxy lưu lựa chọn ở cookie này.
export function profileIdFrom(request: NextRequest) {
  const value = request.cookies.get(PORTAL_PROFILE_COOKIE)?.value;
  return value && PORTAL_GUID.test(value) ? value : undefined;
}

export function writeProfileCookie(response: NextResponse, patientId: string | null) {
  response.cookies.set(PORTAL_PROFILE_COOKIE, patientId ?? "", {
    httpOnly: true,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    ...(patientId ? { maxAge: 7 * 24 * 60 * 60 } : { expires: new Date(0) })
  });
}

export async function portalSessionResponse(upstream: Response) {
  if (!upstream.ok) return portalResponse(upstream);
  const { token, expiresAt } = await upstream.json();
  const expires = new Date(expiresAt);
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/i.test(token) || !Number.isFinite(expires.getTime())) {
    return portalProblem(502, "Phòng khám chưa thể mở phiên đăng nhập.");
  }
  const response = portalResponse(new Response(null, { status: 204 }));
  writePortalCookie(response, token, expires);
  writeProfileCookie(response, null);
  return response;
}
