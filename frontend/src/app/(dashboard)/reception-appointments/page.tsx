"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { ReceptionView } from "@/features/reception/ReceptionView";
import { AppointmentsView } from "@/features/appointments/AppointmentsView";

type Tab = "reception" | "appointments";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "reception", label: "Tiếp đón & Check-in", icon: "🏥" },
  { id: "appointments", label: "Lịch hẹn", icon: "📅" },
];

export default function ReceptionAppointmentsPage() {
  const { user, hasPermission, isLoading } = useAuth();
  const clinicId = user?.activeClinicId;
  const [activeTab, setActiveTab] = useState<Tab>("reception");
  const allowedTabs = TABS.filter((tab) =>
    tab.id === "reception" ? hasPermission("reception.read") : hasPermission("appointments.read")
  );
  const effectiveTab = allowedTabs.some((tab) => tab.id === activeTab) ? activeTab : allowedTabs[0]?.id;

  if (isLoading) {
    return <p role="status" className="p-6 text-sm text-slate-600">Đang kiểm tra quyền truy cập…</p>;
  }

  if (!effectiveTab) {
    return <p role="alert" className="p-6 text-sm text-slate-600">Bạn chưa có quyền xem tiếp đón hoặc lịch hẹn. Liên hệ quản trị viên để được cấp quyền.</p>;
  }

  if (!clinicId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Chọn phòng khám để xem lịch tiếp đón và lịch hẹn.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header with tabs on the left */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 py-3">
            {/* Tabs - aligned left */}
            <nav className="flex gap-1 bg-slate-100 rounded-lg p-1 w-full sm:w-auto" aria-label="Chức năng" role="tablist">
              {allowedTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === tab.id}
                  aria-controls={`panel-${tab.id}`}
                  id={`tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                    effectiveTab === tab.id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6" role="tabpanel" id={`panel-${effectiveTab}`} aria-labelledby={`tab-${effectiveTab}`}>
        {effectiveTab === "reception" ? (
          <ReceptionView key={clinicId} clinicId={clinicId} />
        ) : (
          <AppointmentsView key={clinicId} />
        )}
      </main>
    </div>
  );
}