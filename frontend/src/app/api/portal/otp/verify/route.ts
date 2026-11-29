import type { NextRequest } from "next/server";
import { verifyOtp } from "@/lib/portal-otp-server";

export function POST(request: NextRequest) {
  return verifyOtp(request, true);
}
