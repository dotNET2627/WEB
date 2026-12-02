import type { NextRequest } from "next/server";
import { requestOtp } from "@/lib/portal-otp-server";

export function POST(request: NextRequest) {
  return requestOtp(request, true);
}
