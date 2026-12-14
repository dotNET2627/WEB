"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ClipboardList, House, UserRound } from "lucide-react";

const items = [
  { href: "/portal/dashboard", label: "Trang chủ", icon: House },
  { href: "/portal/booking", label: "Đặt lịch", icon: CalendarDays },
  { href: "/portal/records", label: "Sổ khám", icon: ClipboardList },
  { href: "/portal/profile", label: "Tài khoản", icon: UserRound },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Điều hướng dưới"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="flex">
        {items.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <li key={href} className="flex-1">
              <Link href={href} aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-xs font-medium ${active ? "text-brand" : "text-slate-600"}`}>
                <Icon size={20} aria-hidden="true" /> {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
