"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { recallService } from "@/services/recall-service";
import type { FollowUpRecall, FollowUpRecallStatus } from "@/types/recall";
import { DataTable, type Column } from "@/components/ui/data-table";
import { StatusTag } from "@/components/ui/status-tag";
import { BellRing, CalendarCheck, PhoneCall, X } from "lucide-react";

type FilterTab = "all" | "pending" | "overdue" | "called" | "booked";

export function FollowUpRecallsView() {
  const { user } = useAuth();
  const clinicId = user?.activeClinicId;

  if (!clinicId) {
    return <p className="text-sm text-slate-600">Chọn phòng khám ở thanh điều hướng để xem danh sách nhắc lịch tái khám.</p>;
  }

  return <ClinicFollowUpRecallsView key={clinicId} />;
}

function ClinicFollowUpRecallsView() {
  const [recalls, setRecalls] = useState<FollowUpRecall[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>("pending");
  const [selectedRecall, setSelectedRecall] = useState<FollowUpRecall | null>(null);
  const [nextStatus, setNextStatus] = useState<FollowUpRecallStatus>("Called");
  const [callNotes, setCallNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const loadRecalls = useCallback(async () => {
    setLoading(true);
    try {
      const params =
        activeTab === "overdue"
          ? { overdueOnly: true }
          : activeTab === "pending"
          ? { status: "Pending" as FollowUpRecallStatus }
          : activeTab === "called"
          ? { status: "Called" as FollowUpRecallStatus }
          : activeTab === "booked"
          ? { status: "Booked" as FollowUpRecallStatus }
          : undefined;

      const res = await recallService.getRecalls(params);
      setRecalls(res?.data ?? []);
    } catch (err) {
      console.error("Lỗi tải danh sách nhắc lịch tái khám:", err);
      setRecalls([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadRecalls();
  }, [loadRecalls]);

  const openUpdateModal = (recall: FollowUpRecall) => {
    setSelectedRecall(recall);
    setNextStatus(recall.status === "Pending" ? "Called" : recall.status);
    setCallNotes(recall.callNotes ?? "");
  };

  const handleSaveStatus = async () => {
    if (!selectedRecall) return;
    setIsSaving(true);
    try {
      await recallService.updateStatus(selectedRecall.id, {
        status: nextStatus,
        callNotes: callNotes.trim() || null,
      });
      setSelectedRecall(null);
      await loadRecalls();
    } catch (err) {
      console.error("Lỗi cập nhật trạng thái nhắc lịch:", err);
      alert("Không thể cập nhật trạng thái. Vui lòng thử lại.");
    } finally {
      setIsSaving(false);
    }
  };

  const columns: Column<FollowUpRecall>[] = [
    {
      key: "patient",
      header: "Bệnh nhân",
      render: (row) => (
        <div>
          <div className="font-semibold text-slate-900">{row.patientName}</div>
          <div className="text-xs text-slate-500">Mã BN: {row.patientCode}</div>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Số điện thoại",
      render: (row) =>
        row.patientPhone ? (
          <a
            href={`tel:${row.patientPhone}`}
            className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            {row.patientPhone}
          </a>
        ) : (
          <span className="text-xs text-slate-400">Chưa có SĐT</span>
        ),
    },
    {
      key: "procedure",
      header: "Thủ thuật đã hoàn thành",
      render: (row) => (
        <div>
          <div className="font-medium text-slate-800">{row.procedureName}</div>
          <div className="text-xs text-slate-500">
            Hoàn thành: {new Date(row.completedAt).toLocaleDateString("vi-VN")} (Chu kỳ {row.intervalDays} ngày)
          </div>
        </div>
      ),
    },
    {
      key: "dueDate",
      header: "Ngày hẹn tái khám",
      render: (row) => {
        const due = new Date(row.dueDate);
        const isOverdue = row.status === "Pending" && due < new Date();
        return (
          <span className={`font-medium ${isOverdue ? "text-rose-600" : "text-slate-800"}`}>
            {due.toLocaleDateString("vi-VN")}
            {isOverdue && <span className="ml-1.5 text-xs font-semibold">(Quá hạn)</span>}
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (row) => {
        const map: Record<FollowUpRecallStatus, { label: string; variant: "warning" | "info" | "success" | "neutral" }> = {
          Pending: { label: "Chờ gọi", variant: "warning" },
          Called: { label: "Đã gọi", variant: "info" },
          Booked: { label: "Đã đặt lịch", variant: "success" },
          Cancelled: { label: "Đã hủy", variant: "neutral" },
        };
        const item = map[row.status];
        return <StatusTag variant={item.variant}>{item.label}</StatusTag>;
      },
    },
    {
      key: "callNotes",
      header: "Ghi chú cuộc gọi",
      render: (row) => (
        <div className="max-w-xs truncate text-xs text-slate-600" title={row.callNotes ?? ""}>
          {row.callNotes || "---"}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Thao tác",
      render: (row) => (
        <button
          onClick={() => openUpdateModal(row)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/80 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100 transition"
        >
          <CalendarCheck className="h-3.5 w-3.5" />
          Cập nhật
        </button>
      ),
    },
  ];

  const tabs: { key: FilterTab; label: string }[] = [
    { key: "pending", label: "Chờ gọi" },
    { key: "overdue", label: "Quá hạn" },
    { key: "called", label: "Đã gọi" },
    { key: "booked", label: "Đã đặt lịch" },
    { key: "all", label: "Tất cả" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BellRing className="h-6 w-6 text-teal-600" />
            Danh Sách Nhắc Lịch Tái Khám (Lễ Tân)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi bệnh nhân đến hạn tái khám định kỳ, gọi điện nhắc lịch và cập nhật trạng thái đặt hẹn.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              activeTab === tab.key
                ? "bg-teal-700 text-white shadow-xs"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
        <DataTable
          columns={columns}
          data={recalls}
          isLoading={loading}
          keyExtractor={(row) => row.id}
          emptyTitle="Không có lịch nhắc tái khám"
          emptyDescription="Chưa có bệnh nhân nào trong danh sách lọc hiện tại."
        />
      </div>

      {selectedRecall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-teal-700 px-5 py-3.5 text-white">
              <h3 className="text-sm font-semibold">Cập nhật kết quả gọi điện</h3>
              <button onClick={() => setSelectedRecall(null)} className="rounded-lg p-1 hover:bg-teal-600">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="text-sm">
                <p className="font-semibold text-slate-900">{selectedRecall.patientName}</p>
                <p className="text-xs text-slate-500">
                  SĐT: {selectedRecall.patientPhone || "Chưa có"} — {selectedRecall.procedureName}
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Trạng thái mới</label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as FollowUpRecallStatus)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                >
                  <option value="Called">Đã gọi điện nhắc lịch</option>
                  <option value="Booked">Đã đặt lịch hẹn</option>
                  <option value="Cancelled">Hủy / Bệnh nhân từ chối</option>
                  <option value="Pending">Chờ gọi lại</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú cuộc gọi</label>
                <textarea
                  rows={3}
                  value={callNotes}
                  onChange={(e) => setCallNotes(e.target.value)}
                  placeholder="Ví dụ: Bệnh nhân hẹn cuối tuần sẽ đến khám..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                onClick={() => setSelectedRecall(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                disabled={isSaving}
                onClick={handleSaveStatus}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {isSaving ? "Đang lưu..." : "Lưu cập nhật"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
