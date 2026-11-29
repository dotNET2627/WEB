import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { success: false, error: "Đăng nhập bằng Google hiện chưa mở. Bạn có thể dùng mã phòng khám cấp." },
    { status: 503 }
  );
}
