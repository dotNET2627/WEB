"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Ban, Eye, EyeOff, Loader2, LogIn, Pencil, Plus, Power } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { readAdminPreferences, useAdminPreferences } from "@/lib/admin-preferences";
import { clinicService } from "@/services/clinic-service";
import type { Clinic, ClinicListResponse, CreateClinicRequest, UpdateClinicRequest } from "@/types/clinic";
import { AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { adminButton, adminField, adminPrimary } from "@/features/staff-admin/controls";

const DAYS = [
  { key: "monday", label: "Thứ Hai", short: "T2" },
  { key: "tuesday", label: "Thứ Ba", short: "T3" },
  { key: "wednesday", label: "Thứ Tư", short: "T4" },
  { key: "thursday", label: "Thứ Năm", short: "T5" },
  { key: "friday", label: "Thứ Sáu", short: "T6" },
  { key: "saturday", label: "Thứ Bảy", short: "T7" },
  { key: "sunday", label: "Chủ Nhật", short: "CN" }
];

interface DayHours {
  isOpen: boolean;
  open: string;
  close: string;
}

type Hours = Record<string, DayHours>;

const defaultHours: Hours = Object.fromEntries(DAYS.map((day) => [
  day.key,
  { isOpen: day.key !== "sunday", open: "08:00", close: "20:00" }
]));

function parseHours(value?: Record<string, string> | null): Hours {
  const next: Hours = Object.fromEntries(DAYS.map((day) => [day.key, { ...defaultHours[day.key] }]));
  if (!value) return next;
  for (const day of DAYS) {
    const raw = value[day.key];
    if (!raw || raw === "Đóng cửa") {
      next[day.key] = { ...next[day.key], isOpen: false };
      continue;
    }
    const [open, close] = raw.split("-").map((part) => part.trim());
    if (open && close) next[day.key] = { isOpen: true, open, close };
  }
  return next;
}

function serializeHours(hours: Hours): Record<string, string> {
  return Object.fromEntries(DAYS.map((day) => {
    const value = hours[day.key];
    return [day.key, value.isOpen ? `${value.open} - ${value.close}` : "Đóng cửa"];
  }));
}

function hoursSummary(value?: Record<string, string> | null) {
  if (!value) return "Chưa cấu hình";
  const open = DAYS.filter((day) => value[day.key] && value[day.key] !== "Đóng cửa");
  if (open.length === 0) return "Đóng cửa";
  if (open.length === 1) return `${open[0].short} ${value[open[0].key]}`;
  const unique = new Set(open.map((day) => value[day.key]));
  if (unique.size === 1) return `${open[0].short}–${open[open.length - 1].short} ${value[open[0].key]}`;
  return `${open.length} ngày mở cửa`;
}

function updatePayload(clinic: Clinic, isActive = clinic.isActive): UpdateClinicRequest {
  return {
    name: clinic.name,
    address: clinic.address,
    phoneNumber: clinic.phoneNumber ?? undefined,
    email: clinic.email ?? undefined,
    description: clinic.description ?? undefined,
    openingHours: clinic.openingHours ?? undefined,
    logo: clinic.logo ?? undefined,
    isActive
  };
}

export default function AdminClinicsPage() {
  const { showToast } = useToast();
  const { user, impersonateClinic } = useAuth();
  const preferences = useAdminPreferences();
  const filterRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<ClinicListResponse>();
  const [params, setParams] = useState(() => new URLSearchParams({ page: "1", pageSize: String(readAdminPreferences().pageSize) }));
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Clinic | "new">();
  const [statusTarget, setStatusTarget] = useState<Clinic>();
  const [toggling, setToggling] = useState(false);
  const [enteringId, setEnteringId] = useState<string>();

  const isSuperAdmin = user?.roles?.some((r) => r.toLowerCase() === "superadmin") ?? false;

  useEffect(() => {
    const controller = new AbortController();
    const activeOnlyParam = params.get("activeOnly");
    clinicService.getClinics({
      search: params.get("search") ?? undefined,
      page: Number(params.get("page") ?? 1),
      pageSize: Number(params.get("pageSize") ?? 20),
      activeOnly: activeOnlyParam === "true" ? true : activeOnlyParam === "false" ? false : undefined
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult(data);
          setError("");
        }
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [params, revision]);

  function reload(query?: URLSearchParams) {
    setResult(undefined);
    setError("");
    if (query) setParams(query);
    else setRevision((value) => value + 1);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next = new URLSearchParams({ page: "1", pageSize: String(preferences.pageSize) });
    const term = String(values.get("search") ?? "").trim();
    const activeOnly = String(values.get("activeOnly") ?? "");
    if (term) next.set("search", term);
    if (activeOnly === "true" || activeOnly === "false") next.set("activeOnly", activeOnly);
    reload(next);
  }

  function clearFilters() {
    filterRef.current?.reset();
    reload(new URLSearchParams({ page: "1", pageSize: String(preferences.pageSize) }));
  }

  async function enterClinic(clinic: Clinic) {
    if (enteringId || !clinic.isActive) return;
    if (!window.confirm(`Đăng nhập vào cổng quản lý của "${clinic.name}"?`)) return;
    setEnteringId(clinic.id);
    try {
      await impersonateClinic(clinic.id);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không thể đăng nhập chi nhánh.", "error");
    } finally {
      setEnteringId(undefined);
    }
  }

  async function toggleStatus() {
    if (!statusTarget) return;
    setToggling(true);
    try {
      await clinicService.updateClinic(statusTarget.id, updatePayload(statusTarget, !statusTarget.isActive));
      setStatusTarget(undefined);
      showToast(statusTarget.isActive ? "Đã ngừng hoạt động chi nhánh." : "Đã kích hoạt chi nhánh.", "success");
      reload();
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "Không cập nhật được chi nhánh.", "error");
    } finally {
      setToggling(false);
    }
  }

  const columns: Column<Clinic>[] = [
    {
      key: "clinic",
      header: "Chi nhánh",
      render: (clinic) => (
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-[var(--color-text)]">{clinic.name}</p>
          <p className="max-w-80 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{clinic.address}</p>
        </div>
      )
    },
    {
      key: "contact",
      header: "Liên hệ",
      render: (clinic) => (
        <div className="space-y-1 text-[length:var(--text-sm)]">
          <p className="tabular-nums text-[var(--color-text)]">{clinic.phoneNumber || "—"}</p>
          <p className="break-all text-[var(--color-text-muted)]">{clinic.email || "—"}</p>
        </div>
      )
    },
    {
      key: "hours",
      header: "Giờ mở cửa",
      render: (clinic) => <span className="text-[length:var(--text-sm)] text-[var(--color-text)]">{hoursSummary(clinic.openingHours)}</span>
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (clinic) => <StatusTag variant={clinic.isActive ? "success" : "neutral"}>{clinic.isActive ? "Hoạt động" : "Ngừng hoạt động"}</StatusTag>
    },
    {
      key: "updatedAt",
      header: "Cập nhật",
      render: (clinic) => <span className="whitespace-nowrap text-[length:var(--text-xs)] tabular-nums text-[var(--color-text-muted)]">{formatDateTime(clinic.updatedAt)}</span>
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (clinic) => (
        <div className="flex min-w-max flex-nowrap items-center justify-end gap-1.5">
          <button type="button" className="ui-button px-2.5" onClick={() => setEditing(clinic)}
            aria-label={`Sửa ${clinic.name}`} title="Sửa chi nhánh">
            <Pencil size={17} aria-hidden="true" />
          </button>
          <button type="button" className="ui-button px-2.5" onClick={() => setStatusTarget(clinic)}
            aria-label={`${clinic.isActive ? "Ngừng hoạt động" : "Kích hoạt"} ${clinic.name}`}
            title={clinic.isActive ? "Ngừng hoạt động" : "Kích hoạt lại"}>
            {clinic.isActive
              ? <Ban size={17} className="text-red-700" aria-hidden="true" />
              : <Power size={17} className="text-teal-700" aria-hidden="true" />}
          </button>
          {isSuperAdmin && clinic.isActive && (
            <button type="button" className="ui-button px-2.5 text-teal-700"
              aria-label={`Vào ${clinic.name}`} title={`Đăng nhập ${clinic.name}`}
              disabled={!!enteringId} onClick={() => enterClinic(clinic)}>
              {enteringId === clinic.id
                ? <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                : <LogIn size={17} aria-hidden="true" />}
            </button>
          )}
        </div>
      )
    }
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Mạng lưới chi nhánh"
        title="Quản lý phòng khám & chi nhánh"
        description="Thông tin chi nhánh, giờ mở cửa và trạng thái vận hành. Dữ liệu lấy trực tiếp từ hệ thống."
        actions={
          <button type="button" className="ui-button-primary" onClick={() => setEditing("new")}>
            <Plus size={16} aria-hidden="true" /> Thêm chi nhánh
          </button>
        }
      />

      <AdminPanel padding="compact">
        <form ref={filterRef} className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={search}>
          <label className="min-w-0 flex-1 space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Tìm chi nhánh</span>
            <input type="search" name="search" autoComplete="off" maxLength={200} className={adminField} placeholder="Tên hoặc địa chỉ…" />
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Trạng thái</span>
            <select name="activeOnly" className={adminField}>
              <option value="">Tất cả</option>
              <option value="true">Hoạt động</option>
              <option value="false">Ngừng hoạt động</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={adminButton}>Tìm</button>
            <button type="button" className={adminButton} onClick={clearFilters}>Xóa lọc</button>
          </div>
        </form>
      </AdminPanel>

      <DataTable<Clinic>
        columns={columns}
        data={result?.items ?? []}
        keyExtractor={(clinic) => clinic.id}
        isLoading={!result && !error}
        error={error}
        onRetry={() => reload()}
        page={result?.page ?? 1}
        pageSize={result?.pageSize ?? 20}
        totalCount={result?.totalCount ?? 0}
        onPageChange={(page) => {
          const query = new URLSearchParams(params);
          query.set("page", String(page));
          reload(query);
        }}
        emptyTitle="Chưa có chi nhánh"
        emptyDescription="Thêm chi nhánh đầu tiên để bắt đầu quản lý mạng lưới."
        isFiltered={Boolean(params.get("search") || params.get("activeOnly"))}
        onClearFilter={clearFilters}
        minWidth="60rem"
        density={preferences.density}
        emptyAction={<button type="button" className={adminPrimary} onClick={() => setEditing("new")}>Thêm chi nhánh</button>}
      />

      {editing && (
        <ClinicDrawer
          clinic={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            showToast(editing === "new" ? "Đã tạo chi nhánh." : "Đã cập nhật chi nhánh.", "success");
            reload();
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(undefined)}
        onConfirm={toggleStatus}
        title={statusTarget?.isActive ? "Ngừng hoạt động chi nhánh" : "Kích hoạt chi nhánh"}
        description={statusTarget ? `${statusTarget.name} sẽ ${statusTarget.isActive ? "không còn nhận lịch hẹn mới và bị ẩn khỏi danh sách đang hoạt động" : "hoạt động trở lại và có thể nhận lịch hẹn"}. Dữ liệu cũ được giữ nguyên.` : ""}
        confirmLabel={statusTarget?.isActive ? "Ngừng hoạt động" : "Kích hoạt"}
        isDestructive={Boolean(statusTarget?.isActive)}
        isLoading={toggling}
      />
    </div>
  );
}

function ClinicDrawer({ clinic, onClose, onSaved }: {
  clinic?: Clinic;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(clinic?.name ?? "");
  const [address, setAddress] = useState(clinic?.address ?? "");
  const [phoneNumber, setPhoneNumber] = useState(clinic?.phoneNumber ?? "");
  const [email, setEmail] = useState(clinic?.email ?? "");
  const [description, setDescription] = useState(clinic?.description ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [hours, setHours] = useState<Hours>(() => parseHours(clinic?.openingHours));
  const [isActive, setIsActive] = useState(clinic?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate() {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Tên chi nhánh không được để trống.";
    if (!address.trim()) next.address = "Địa chỉ không được để trống.";
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = "Email không hợp lệ.";
    for (const day of DAYS) {
      const value = hours[day.key];
      if (value.isOpen && value.open >= value.close) next[day.key] = `${day.label}: giờ mở phải trước giờ đóng.`;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;
    const payload: CreateClinicRequest = {
      name: name.trim(),
      address: address.trim(),
      phoneNumber: phoneNumber.trim() || undefined,
      email: email.trim() || undefined,
      description: description.trim() || undefined,
      openingHours: serializeHours(hours),
      logo: clinic?.logo ?? undefined,
      password: password || undefined
    };
    setSaving(true);
    setError("");
    try {
      if (clinic) await clinicService.updateClinic(clinic.id, { ...payload, isActive });
      else await clinicService.createClinic(payload);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được chi nhánh.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      isOpen
      onClose={onClose}
      title={clinic ? "Cập nhật chi nhánh" : "Thêm chi nhánh"}
      description="Thông tin hiển thị với nhân viên và bệnh nhân trong chi nhánh."
      placement="right"
      width="wide"
    >
      <form className="space-y-5" onSubmit={submit}>
        <fieldset disabled={saving} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Tên chi nhánh <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
              <input className={adminField} name="name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} />
              {errors.name && <span role="alert" className="text-[length:var(--text-xs)] text-[var(--color-danger)]">{errors.name}</span>}
            </label>
            <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Số điện thoại</span>
              <input className={adminField} name="phoneNumber" autoComplete="tel" type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} maxLength={20} />
            </label>
          </div>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Địa chỉ <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <input className={adminField} name="address" autoComplete="street-address" value={address} onChange={(event) => setAddress(event.target.value)} required maxLength={300} />
            {errors.address && <span role="alert" className="text-[length:var(--text-xs)] text-[var(--color-danger)]">{errors.address}</span>}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Email đăng nhập</span>
              <input className={adminField} name="email" required={!clinic || Boolean(password)} autoComplete="off" spellCheck={false} type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={150} />
              {errors.email && <span role="alert" className="text-[length:var(--text-xs)] text-[var(--color-danger)]">{errors.email}</span>}
            </label>
            <div className="space-y-1 text-[length:var(--text-sm)] font-medium">
              <label htmlFor="clinic-password">Mật khẩu</label>
              <div className="relative">
                <input id="clinic-password" name="password" className={adminField + " pr-12"}
                  type={showPassword ? "text" : "password"} autoComplete="new-password"
                  value={password} onChange={event => setPassword(event.target.value)}
                  required={!clinic} minLength={12} maxLength={128}
                  aria-describedby="clinic-password-hint" />
                <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-600"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={showPassword}
                  onClick={() => setShowPassword(value => !value)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <p id="clinic-password-hint" className="text-xs font-normal text-slate-600">
                {clinic ? "Nhập từ 12 ký tự để đặt mật khẩu. Để trống để giữ nguyên." : "Mật khẩu đăng nhập từ 12 đến 128 ký tự."}
              </p>
            </div>
          </div>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Mô tả</span>
            <textarea className="ui-field min-h-20 resize-y" name="description" autoComplete="off" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} />
          </label>
          <label className="flex items-start gap-2 text-[length:var(--text-sm)] text-[var(--color-text)]">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]"
              checked={isActive}
              disabled={!clinic || saving}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            <span>
              <span className="block font-medium">Đang hoạt động</span>
              <span className="mt-0.5 block text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
                {clinic ? "Chi nhánh ngừng hoạt động sẽ không nhận lịch hẹn mới." : "Chi nhánh mới luôn được tạo ở trạng thái hoạt động."}
              </span>
            </span>
          </label>

          <fieldset className="space-y-2 rounded-[var(--radius)] border border-[var(--color-border)] p-4">
            <legend className="px-1 text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">Giờ mở cửa</legend>
            {DAYS.map((day) => {
              const value = hours[day.key];
              return (
                <div key={day.key} className="grid items-center gap-2 sm:grid-cols-[7rem_auto_auto_1fr]">
                  <label className="flex items-center gap-2 text-[length:var(--text-sm)] text-[var(--color-text)]">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-primary)]"
                      checked={value.isOpen}
                      onChange={(event) => setHours((previous) => ({ ...previous, [day.key]: { ...value, isOpen: event.target.checked } }))}
                    />
                    {day.label}
                  </label>
                  <input
                    type="time"
                    name={`${day.key}-open`}
                    autoComplete="off"
                    className="ui-field w-32"
                    value={value.open}
                    disabled={!value.isOpen}
                    onChange={(event) => setHours((previous) => ({ ...previous, [day.key]: { ...value, open: event.target.value } }))}
                    aria-label={`${day.label} giờ mở`}
                  />
                  <span className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">đến</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="time"
                      name={`${day.key}-close`}
                      autoComplete="off"
                      className="ui-field w-32"
                      value={value.close}
                      disabled={!value.isOpen}
                      onChange={(event) => setHours((previous) => ({ ...previous, [day.key]: { ...value, close: event.target.value } }))}
                      aria-label={`${day.label} giờ đóng`}
                    />
                    {errors[day.key] && <span role="alert" className="text-[length:var(--text-xs)] text-[var(--color-danger)]">{errors[day.key]}</span>}
                  </div>
                </div>
              );
            })}
          </fieldset>

          {error && <AdminAlert tone="danger">{error}</AdminAlert>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="ui-button" onClick={onClose} disabled={saving}>Hủy bỏ</button>
            <button type="submit" className={adminPrimary} disabled={saving}>{saving ? "Đang lưu…" : clinic ? "Lưu thay đổi" : "Tạo chi nhánh"}</button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
