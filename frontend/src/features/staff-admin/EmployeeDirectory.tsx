"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Eye, Filter, FilterX, Pencil, Plus, Search } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { employeeService, type Employee } from "@/services/employee-service";
import type { PagedResponse } from "@/types/api";

const positions = ["Lao công", "Bảo vệ", "Tạp vụ", "Kỹ thuật viên", "Nhân viên bảo trì", "Tài xế", "Kế toán", "Hành chính"];
const status = (active: boolean) => active ? "Đang làm việc" : "Đã nghỉ";
const date = (value: string | null) => value ? value.split("-").reverse().join("/") : "—";
const defaults = { search: "", active: "", page: 1, pageSize: 20 };
type Dialog = { mode: "add" } | { mode: "view" | "edit"; employee: Employee };

export function EmployeeDirectory() {
  const { user, hasPermission } = useAuth();
  if (!hasPermission("settings.manage")) return <p role="alert">Bạn chưa có quyền quản lý thông tin nhân viên.</p>;
  if (!user?.activeClinicId) return <p role="alert">Chọn chi nhánh để xem thông tin nhân viên.</p>;
  return <Directory key={user.activeClinicId} />;
}

function Directory() {
  const { showToast } = useToast();
  const [filters, setFilters] = useState(defaults);
  const [result, setResult] = useState<PagedResponse<Employee>>();
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog>();
  const filtered = Boolean(filters.search.trim() || filters.active);

  function reload(changes: Partial<typeof defaults>) {
    setError("");
    setResult(undefined);
    setFilters((previous) => ({ ...previous, page: 1, ...changes }));
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(filters.page), pageSize: String(filters.pageSize) });
    if (filters.search.trim()) params.set("search", filters.search.trim());
    if (filters.active) params.set("isActive", filters.active);
    const timer = setTimeout(() => {
      employeeService.list(params, controller.signal)
        .then((data) => { if (!controller.signal.aborted) setResult(data); })
        .catch((cause) => { if (!controller.signal.aborted) setError(cause.message); });
    }, filters.search ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters]);

  const columns: Column<Employee>[] = [
    { key: "name", header: "Nhân viên", render: (e) => (
      <button type="button" className="text-left font-semibold text-teal-800 hover:underline"
        onClick={() => setDialog({ mode: "view", employee: e })}>{e.fullName}</button>
    ) },
    { key: "position", header: "Chức vụ", render: (e) => e.position },
    { key: "phone", header: "Số điện thoại", render: (e) => e.phone ?? "—" },
    { key: "start", header: "Ngày vào làm", render: (e) => date(e.startDate) },
    { key: "status", header: "Trạng thái", render: (e) => (
      <StatusTag variant={e.isActive ? "success" : "neutral"}>{status(e.isActive)}</StatusTag>
    ) },
    { key: "actions", header: "Thao tác", align: "right", render: (e) => (
      <div className="flex justify-end gap-2">
        <button type="button" title="Xem thông tin" aria-label={`Xem thông tin ${e.fullName}`}
          className="ui-button-primary size-9 p-0" onClick={() => setDialog({ mode: "view", employee: e })}>
          <Eye className="size-4" />
        </button>
        <button type="button" title="Chỉnh sửa" aria-label={`Chỉnh sửa ${e.fullName}`}
          className="ui-button size-9 p-0" onClick={() => setDialog({ mode: "edit", employee: e })}>
          <Pencil className="size-4" />
        </button>
      </div>
    ) },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Thông tin nhân viên</h1>
          <p className="mt-1 text-sm text-slate-600">Hồ sơ nhân viên tại chi nhánh. Thêm hồ sơ sẽ không tạo tài khoản đăng nhập.</p>
        </div>
        <button type="button" className="ui-button-primary" onClick={() => setDialog({ mode: "add" })}>
          <Plus className="size-4" /> Thêm nhân viên
        </button>
      </header>
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <h2 className="flex items-center gap-2 bg-gradient-to-r from-cyan-950 to-teal-700 px-4 py-2 text-sm font-semibold text-white">
          <Filter className="size-4" /> Bộ lọc
        </h2>
        <div className="grid gap-3 p-4 md:grid-cols-[2fr_1fr_auto]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input className="ui-field pl-10" type="search" maxLength={200} aria-label="Tìm nhân viên"
              placeholder="Tên, số điện thoại hoặc chức vụ" value={filters.search}
              onChange={(event) => reload({ search: event.target.value })} />
          </label>
          <select className="ui-field" aria-label="Lọc trạng thái" value={filters.active}
            onChange={(event) => reload({ active: event.target.value })}>
            <option value="">Tất cả trạng thái</option>
            <option value="true">Đang làm việc</option>
            <option value="false">Đã nghỉ</option>
          </select>
          <button type="button" className="ui-button" disabled={!filtered} onClick={() => reload(defaults)}>
            <FilterX className="size-4" /> Xóa lọc
          </button>
        </div>
      </section>
      <DataTable columns={columns} data={result?.items ?? []} keyExtractor={(employee) => employee.id}
        isLoading={!result && !error} error={error} onRetry={() => reload(filters)}
        page={filters.page} pageSize={filters.pageSize} totalCount={result?.totalCount ?? 0}
        onPageChange={(page) => reload({ page })} onPageSizeChange={(pageSize) => reload({ pageSize })}
        isFiltered={filtered} onClearFilter={() => reload(defaults)} minWidth="51rem"
        emptyTitle="Chưa có hồ sơ nhân viên" emptyDescription="Chọn Thêm nhân viên để lưu hồ sơ lao công, bảo vệ hoặc nhân viên khác tại chi nhánh." />
      {dialog?.mode === "view" && <EmployeeDetails employee={dialog.employee} close={() => setDialog(undefined)}
        edit={() => setDialog({ mode: "edit", employee: dialog.employee })} />}
      {dialog && dialog.mode !== "view" && <EmployeeForm
        employee={dialog.mode === "edit" ? dialog.employee : undefined}
        close={() => setDialog(undefined)}
        saved={() => {
          setDialog(undefined);
          showToast(dialog.mode === "add" ? "Đã thêm nhân viên." : "Đã cập nhật hồ sơ nhân viên.", "success");
          reload(dialog.mode === "add" ? defaults : {});
        }} />}
    </div>
  );
}

function EmployeeDetails({ employee, close, edit }: { employee: Employee; close: () => void; edit: () => void }) {
  const fields = [
    ["Chức vụ", employee.position], ["Trạng thái", status(employee.isActive)],
    ["Số điện thoại", employee.phone], ["Ngày vào làm", date(employee.startDate)],
    ["Địa chỉ", employee.address], ["Ghi chú", employee.notes],
  ];
  return (
    <Drawer isOpen title={employee.fullName} description="Thông tin nhân viên" onClose={close}
      footer={<>
        <button className="ui-button" onClick={close}>Đóng</button>
        <button className="ui-button-primary" onClick={edit}><Pencil className="size-4" /> Chỉnh sửa</button>
      </>}>
      <dl className="divide-y divide-slate-100">
        {fields.map(([label, value]) => (
          <div key={label} className="grid gap-1 py-3 text-sm sm:grid-cols-[9rem_1fr]">
            <dt className="text-slate-500">{label}</dt>
            <dd className="whitespace-pre-wrap break-words font-medium">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </Drawer>
  );
}

function EmployeeForm({ employee, close, saved }: { employee?: Employee; close: () => void; saved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    if (!read("fullName") || !read("position")) {
      setError("Vui lòng nhập họ tên và chức vụ.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await employeeService.save({
        fullName: read("fullName"), position: read("position"), phone: read("phone") || null,
        address: read("address") || null, startDate: read("startDate") || null, notes: read("notes") || null,
        isActive: read("isActive") === "true",
      }, employee?.id);
      saved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu hồ sơ nhân viên.");
      setBusy(false);
    }
  }

  return (
    <Drawer isOpen title={employee ? "Chỉnh sửa nhân viên" : "Thêm nhân viên"} onClose={() => { if (!busy) close(); }}
      footer={<>
        <button type="button" className="ui-button" disabled={busy} onClick={close}>Hủy</button>
        <button type="submit" form="employee-form" className="ui-button-primary" disabled={busy}>
          {busy ? "Đang lưu…" : "Lưu hồ sơ"}
        </button>
      </>}>
      <form id="employee-form" onSubmit={submit} autoComplete="off">
        <fieldset disabled={busy} className="grid gap-4 text-sm font-medium sm:grid-cols-2">
          <label className="space-y-1"><span>Họ và tên *</span>
            <input className="ui-field" name="fullName" required maxLength={120} defaultValue={employee?.fullName} />
          </label>
          <label className="space-y-1"><span>Chức vụ *</span>
            <input className="ui-field" name="position" required maxLength={80} list="job-options"
              placeholder="Chọn hoặc nhập chức vụ" defaultValue={employee?.position} />
            <datalist id="job-options">{positions.map((job) => <option key={job} value={job} />)}</datalist>
          </label>
          <label className="space-y-1"><span>Số điện thoại</span>
            <input className="ui-field" type="tel" name="phone" maxLength={30} defaultValue={employee?.phone ?? ""} />
          </label>
          <label className="space-y-1"><span>Ngày vào làm</span>
            <input className="ui-field" type="date" name="startDate" defaultValue={employee?.startDate ?? ""} />
          </label>
          <label className="space-y-1 sm:col-span-2"><span>Địa chỉ</span>
            <input className="ui-field" name="address" maxLength={250} defaultValue={employee?.address ?? ""} />
          </label>
          <label className="space-y-1 sm:col-span-2"><span>Trạng thái</span>
            <select className="ui-field" name="isActive" defaultValue={String(employee?.isActive ?? true)}>
              <option value="true">Đang làm việc</option>
              <option value="false">Đã nghỉ</option>
            </select>
          </label>
          <label className="space-y-1 sm:col-span-2"><span>Ghi chú</span>
            <textarea className="ui-field" rows={3} name="notes" maxLength={500} defaultValue={employee?.notes ?? ""} />
          </label>
        </fieldset>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </form>
    </Drawer>
  );
}
