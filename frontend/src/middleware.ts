import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { PORTAL_COOKIE, portalAuthPath } from "@/lib/portal-auth";

// =========================================================================
// DANH SÁCH CÁC ĐƯỜNG LINK ĐÃ CÓ TRONG HỆ THỐNG (KNOWN ROUTES)
// =========================================================================

// Các đường dẫn khớp chính xác
const EXACT_KNOWN_ROUTES = new Set([
  "/",
  "/dental",
  "/dental/login",
  "/dental/forgot-password",
  "/dental/dashboard",
  "/portal",
  "/portal/login",
  "/portal/register",
  "/portal/account",
  "/portal/activate",
  "/portal/connect-google",
  "/portal/connect-otp",
  "/portal/booking",
  "/portal/dashboard",
  "/admin",
  "/admin/login",
  "/admin/dashboard",
]);

// Các tiền tố đường dẫn hợp lệ của từng phân hệ
const KNOWN_ROUTE_PREFIXES = [
  // 1. Phân hệ Quản trị hệ thống (Admin Portal)
  "/admin/dashboard",
  "/admin/users",
  "/admin/roles",
  "/admin/clinics",
  "/admin/audit-logs",
  "/admin/settings",

  // 2. Phân hệ Bệnh nhân (Patient Portal)
  "/portal/dashboard",

  // 3. Phân hệ Nghiệp vụ Phòng khám (Clinic Staff Portal)
  "/dental/analytics",
  "/dental/appointments",
  "/dental/audit-logs",
  "/dental/clinics",
  "/dental/clinic-users",
  "/dental/employees",
  "/dental/doctors",
  "/dental/inventory",
  "/dental/invoices",
  "/dental/patients",
  "/dental/prescriptions",
  "/dental/promotions",
  "/dental/reception",
  "/dental/reception-appointments",
  "/dental/reports",
  "/dental/services",
  "/dental/settings",
  "/dental/treatment-plans",
];

// Đường dẫn Clinic cũ (chưa có tiền tố /dental) -> chuyển hướng sang URL mới.
const LEGACY_CLINIC_ROOTS = [
  "/login",
  "/forgot-password",
  "/dashboard",
  "/analytics",
  "/appointments",
  "/audit-logs",
  "/clinics",
  "/clinic-users",
  "/doctors",
  "/inventory",
  "/invoices",
  "/patients",
  "/prescriptions",
  "/promotions",
  "/reception",
  "/reception-appointments",
  "/reports",
  "/services",
  "/settings",
  "/treatment-plans",
];

const CLINIC_PUBLIC_PATHS = ["/dental/login", "/dental/forgot-password"];
const PATIENT_PUBLIC_PATHS = ["/portal", "/portal/login", "/portal/register", "/portal/activate"];
const LIVE_ADMIN_PATHS = new Set(["/admin", "/admin/login", "/admin/dashboard", "/admin/users", "/admin/roles", "/admin/audit-logs", "/admin/clinics", "/admin/settings"]);

function isKnownRoute(pathname: string): boolean {
  if (EXACT_KNOWN_ROUTES.has(pathname)) return true;
  return KNOWN_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function legacyClinicRoot(pathname: string): string | undefined {
  return LEGACY_CLINIC_ROOTS.find(
    (root) => pathname === root || pathname.startsWith(`${root}/`)
  );
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const authRole = request.cookies.get("auth_role")?.value?.toLowerCase();
  const production = process.env.NODE_ENV === "production";
  const hasSession = request.cookies.has("auth_session") && authRole !== "patient";

  if (production) {
    if (pathname.startsWith("/admin/") && !LIVE_ADMIN_PATHS.has(pathname)) {
      return NextResponse.redirect(new URL("/admin/dashboard", request.url));
    }
  }

  if (pathname === "/") return NextResponse.next();

  // Chuyển URL Clinic cũ sang tiền tố /dental, giữ nguyên query string.
  if (legacyClinicRoot(pathname)) {
    const legacyUrl = request.nextUrl.clone();
    legacyUrl.pathname = `/dental${pathname}`;
    return NextResponse.redirect(legacyUrl);
  }

  if (pathname === "/dental" || pathname === "/dental/") {
    return NextResponse.redirect(new URL("/dental/dashboard", request.url));
  }

  // =========================================================================
  // 1. KIỂM TRA ĐƯỜNG LINK CÓ THUỘC CÁC ĐƯỜNG LINK ĐÃ CÓ KHÔNG
  // Nếu không thuộc các đường link đã có -> Cho qua để Next.js render trang lỗi 404
  // =========================================================================
  if (!isKnownRoute(pathname)) {
    return NextResponse.next();
  }

  // =========================================================================
  // 2. VÙNG ADMIN PORTAL (/admin, /admin/*)
  // =========================================================================
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  if (isAdminRoute) {
    const isAdminLogin = pathname === "/admin/login";

    // Chưa có session mà cố vào các trang /admin/* (khác /admin/login)
    if (!hasSession && !isAdminLogin) {
      const adminLoginUrl = new URL("/admin/login", request.url);
      adminLoginUrl.searchParams.set("returnUrl", pathname);
      return NextResponse.redirect(adminLoginUrl);
    }

    // Đã có session nhưng không phải superadmin cố truy cập các trang /admin/* (khác /admin/login)
    if (hasSession && authRole !== "superadmin" && !isAdminLogin) {
      return NextResponse.redirect(new URL("/admin/login?error=unauthorized", request.url));
    }

    // Đã đăng nhập với quyền superadmin mà truy cập /admin/login
    if (hasSession && authRole === "superadmin" && isAdminLogin) {
      return NextResponse.redirect(new URL("/admin/dashboard", request.url));
    }

    return NextResponse.next();
  }

  // =========================================================================
  // 3. VÙNG PATIENT PORTAL (/portal, /portal/*)
  // =========================================================================
  const isPatientRoute = pathname === "/portal" || pathname.startsWith("/portal/");
  if (isPatientRoute) {
    if (!PATIENT_PUBLIC_PATHS.includes(pathname) && !request.cookies.has(PORTAL_COOKIE)) {
      return NextResponse.redirect(new URL(portalAuthPath("login", pathname), request.url));
    }

    return NextResponse.next();
  }

  // =========================================================================
  // 4. VÙNG CLINIC STAFF PORTAL (/dental/*)
  // =========================================================================
  const isClinicPublic = CLINIC_PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );

  // Chưa có cookie mà vào các trang nghiệp vụ phòng khám (/dental/dashboard, /dental/patients,...)
  if (!hasSession && !isClinicPublic) {
    const loginUrl = new URL("/dental/login", request.url);
    loginUrl.searchParams.set("returnUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Đã có cookie nhân viên/admin mà truy cập /dental/login
  if (
    hasSession &&
    (authRole === "superadmin" ||
      authRole === "staff" ||
      authRole === "doctor" ||
      authRole === "receptionist") &&
    pathname === "/dental/login"
  ) {
    return NextResponse.redirect(new URL("/dental/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|images|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
