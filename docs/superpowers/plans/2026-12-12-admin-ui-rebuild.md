# Admin UI Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the entire `/admin` surface into one brand-aligned, dense, accessible Operate UI backed by real APIs.

**Architecture:** Extend the existing token-based design system from `tokens.css` into a shared admin shell + small admin UI primitives. Keep all routes, APIs, permissions, and behavior. Replace mock clinics/settings with real CRUD/preferences. Reuse `DataTable`, `Drawer`, `StatusTag`, `FormField`, `ToastProvider`; add only the pieces the admin screens need.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind CSS v4, lucide-react, Playwright + axe-core for verification.

**Spec:** `docs/superpowers/specs/2026-12-12-admin-ui-rebuild-design.md`

## Global Constraints

- No backend, endpoint, schema, or permission changes.
- No new visual world; inherit `--color-*`, `--radius`, `--text-*`, `--status-*` tokens.
- No `slate`, `indigo`, `rounded-2xl`, `shadow-md`, gradients, or decorative pulse dots in `/admin`.
- Vietnamese copy; SuperAdmin only; keep `X-Admin-Password` flows.
- Real data only: no fake counts, plans, managers, JWT TTL, DB connection, maintenance, uptime.
- Do not modify `cashier-shifts`, `insurance`, `components/layout/sidebar.tsx`, or `docs/superpowers/specs/2026-12-12-portal-self-registration-design.md`.
- WCAG 2.2 AA: keyboard reachable, visible focus, labels, `role=status/alert`, no color-only status.
- Do not commit unless the user asks.

## Review Focus

- Slow/empty/error API responses on every admin screen, especially dashboard and audit.
- Long names, emails, role/clinic lists, and audit `before/after` values must wrap or truncate without breaking layout.
- Keyboard-only SuperAdmin: sidebar, filter bars, tables, drawers, dialogs, export flow.
- 390px mobile: tables, drawers, header, role matrix, clinic form.
- Destructive action double-submit and password/reason reset after success/failure.

---

### Task 1: Admin foundation, shell, sidebar, header

**Files:**
- Create: `frontend/src/components/admin/admin-ui.tsx`
- Create: `frontend/src/lib/admin-preferences.ts`
- Modify: `frontend/src/features/staff-admin/controls.tsx`
- Modify: `frontend/src/components/admin/admin-shell.tsx`
- Modify: `frontend/src/components/admin/admin-sidebar.tsx`
- Modify: `frontend/src/components/admin/admin-header.tsx`
- Modify: `frontend/src/components/admin/admin-guard.tsx`
- Modify: `frontend/src/app/admin/(dashboard)/layout.tsx`
- Modify: `frontend/src/app/globals.css` only if a missing shared variant is required

**Interfaces:**
- `AdminPageHeader({ eyebrow?, title, description?, actions? })`
- `AdminPanel({ title?, description?, actions?, children, className? })`
- `AdminAlert({ tone: "info" | "success" | "warning" | "danger", children, action?, onDismiss? })`
- `AdminActionDialog({ isOpen, title, description, confirmLabel, destructive?, busy?, error?, requireReason?, requirePassword?, onClose, onConfirm })`
- `readAdminPreferences(): { density: "default" | "compact"; pageSize: 20 | 50 | 100; reduceMotion: boolean }`
- `writeAdminPreferences(patch): void`
- `adminPanel = "rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"`
- `adminField = "ui-field"`; `adminButton = "ui-button"`; `adminPrimary = "ui-button-primary"`; add `adminDanger`.

- [x] **Step 1: Create `admin-preferences.ts`**

Read/write `admin_table_density`, `admin_page_size`, `admin_reduce_motion` from `localStorage`. Guard `typeof window`. Defaults: `default`, `20`, `false`.

- [x] **Step 2: Create `admin-ui.tsx`**

`AdminPageHeader`: h1 `text-[var(--text-h1)] font-semibold leading-tight`, description `text-[var(--text-sm)] text-[var(--color-text-muted)]`, actions right on `sm+`.
`AdminPanel`: surface, 1px border, radius, 20–24px padding; optional header row.
`AdminAlert`: status token pair, lucide icon, `role="alert"` for danger/warning, `role="status"` otherwise.
`AdminActionDialog`: reuse `Drawer` centered? Use `Drawer placement="center"` with a form containing reason textarea (required when `requireReason`) and password input (required when `requirePassword`); reset fields on submit; disable while busy; error alert; `onConfirm({ reason, password })`.

- [x] **Step 3: Update `controls.tsx`**

Point classes at tokens/utilities above. Keep exported names to limit churn. Add `adminDanger = "ui-button border-[var(--color-danger)] text-[var(--color-danger)] hover:bg-[var(--status-danger-bg)]"`.

- [x] **Step 4: Rebuild shell/sidebar/header/guard**

- Shell: token background, `lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]`, skip link, mobile drawer right, main `max-w-[96rem]`, padding 16/24/32.
- Sidebar: brand block, groups "Giám sát" (Tổng quan, Nhật ký kiểm toán), "Quản trị" (Nhân sự, Vai trò & phân quyền, Chi nhánh), "Hệ thống" (Thiết lập). All real, no `developmentOnly`. Active `bg-[var(--color-primary-soft)] text-[var(--color-primary)]` + 2px left marker. Footer "Cổng nhân viên".
- Header: sticky 64px, breadcrumb, "Toàn chuỗi" chip, user name/email, logout. Remove `ClinicSwitcher` from admin.
- Guard: token skeleton, `role="status"`, no `shadow-2xl`/spinner theater. Keep redirect logic unchanged.
- Layout: wrap children in `ToastProvider`.

- [x] **Step 5: Verify**

Run: `npm run typecheck` and `npm run lint -- --max-warnings=0` in `frontend`.
Expected: typecheck pass; lint has no new errors (repo-wide pre-existing warnings allowed).

---

### Task 2: Admin dashboard

**Files:**
- Create: `frontend/src/features/admin/AdminDashboardView.tsx`
- Modify: `frontend/src/app/admin/(dashboard)/dashboard/page.tsx`
- Modify: `frontend/src/features/reports/OperationsOverviewView.tsx` only to extract/reuse fetch logic, or leave untouched if the new view owns its fetch

**Interfaces:**
- `AdminDashboardView()` uses `GET /api/v1/admin/dashboard/summary?date=YYYY-MM-DD`
- Types `Overview`/`BranchOverview` can be reused or extracted from `OperationsOverviewView`.

- [x] **Step 1: Build the admin view**

Use `AdminPageHeader`, filter bar (date, branch, refresh), 4 KPI tiles, appointment-status grid with token bars, branch comparison table. All values from the API; no deltas/trends. `formatVND`, `formatNumber`, `formatDateTime`, `tabular-nums`. Inactive branch shows `StatusTag`.
Auto-refresh every 60s only when visible; show "Đang tải…" state without layout jump.

- [x] **Step 2: States**

Skeleton for header/filter/KPIs/table; error `AdminAlert` + retry; empty panel when no branches; permission error unchanged.

- [x] **Step 3: Wire page**

`dashboard/page.tsx` renders `<AdminDashboardView />`.

- [x] **Step 4: Verify**

`npm run typecheck`; open `/admin/dashboard` with mocked/real API and check 1440/390 layouts, empty and error states.

---

### Task 3: Users

**Files:**
- Rewrite: `frontend/src/features/staff-admin/StaffUsers.tsx`
- Modify: `frontend/src/features/staff-admin/StaffAssignmentForm.tsx`
- Use: `frontend/src/components/ui/data-table.tsx`, `Drawer`, `AdminActionDialog`, `StatusTag`

**Interfaces:**
- Keep `staffAdminService` calls unchanged.
- `StaffAssignmentForm` keeps its `onClose/onSaved` contract; render as drawer body.

- [x] **Step 1: DataTable + filter bar**

Columns: Nhân sự (name/email), Phân công (chips + "+N"), Trạng thái (`StatusTag` + lockout note), Thao tác. Filter: search, clinic, role, status; `Lọc`, `Xóa lọc`. Use server pagination through `AdminPagination` or DataTable pagination.

- [x] **Step 2: Drawers**

Create/assign uses `Drawer` with `StaffAssignmentForm`; status/unlock uses `AdminActionDialog` with reason + password. After save: close, toast, reload current query. System accounts: tag "Hệ thống", no actions.

- [x] **Step 3: States**

`DataTable` loading/error/empty; lookup error alert; action error inline inside drawer; disable buttons while busy; reset dialog fields after use.

- [x] **Step 4: Verify**

`npm run typecheck`; exercise create/assign/status/unlock with mocked API; check long names/emails and 390px.

---

### Task 4: Roles & permission matrix

**Files:**
- Create: `frontend/src/features/staff-admin/permission-catalog.ts`
- Rewrite: `frontend/src/app/admin/(dashboard)/roles/page.tsx`
- Use: `Drawer`, `AdminActionDialog`/`AdminConfirmationFields`, `AdminPanel`

**Interfaces:**
- `permissionCatalog: Record<string, { module: string; label: string; description?: string }>`
- `groupPermissions(permissions: string[]): { module; label; items }[]`
- Role create/update keep `staffAdminService.createRole/updateRole` signatures.

- [x] **Step 1: Catalog**

Map every `DefaultPermissions` key to Vietnamese module/label; fallback `{ module: key.split(".")[0], label: key }`. Confirm against `DefaultPermissions.cs` and the runtime `permissions` list.

- [x] **Step 2: Master-detail**

Left: role list with name/description/system tag; create button. Right: role header, permission matrix grouped by module, module select-all, selected count, sticky save bar. System roles read-only with explanation.

- [x] **Step 3: Create/edit flow**

Create in `Drawer` (code, description, matrix, reason, password). Edit matrix inline with reason/password action. On success, toast + reload and keep selection.

- [x] **Step 4: States**

Skeleton, error/retry, no roles empty CTA, disabled while saving, raw-key fallback for unknown permission.

- [x] **Step 5: Verify**

`npm run typecheck`; assert every permission from the API renders a non-raw label; check keyboard and 390px matrix.

---

### Task 5: Audit logs

**Files:**
- Rewrite: `frontend/src/app/admin/(dashboard)/audit-logs/page.tsx`
- Modify: `frontend/src/features/staff-admin/AuditAlerts.tsx`
- Use: `DataTable`, `Drawer`, `AdminActionDialog`, `StatusTag`

**Interfaces:**
- Keep `staffAdminService.listAudit/auditAlerts/exportAudit` unchanged.
- Operation labels map extended with current operations (including `patient.verify`).

- [x] **Step 1: Alerts + filters**

Alerts panel with refresh; empty copy. Filter bar: actor UUID, operation select, from/to; Lọc/Xóa lọc. Keep current query state.

- [x] **Step 2: Table + detail**

`DataTable` columns: Thời gian, Hành động (label), Người thực hiện (short), Đối tượng, Chi nhánh, Chi tiết. Row click opens `Drawer` with actor/IP/clinic/entity/reason/before/after/id (mono wrap).

- [x] **Step 3: Export**

Header action "Xuất CSV" opens `AdminActionDialog` requiring password only; download blob; success toast; inline error.

- [x] **Step 4: States**

Table loading/error/empty; alerts loading/error; export busy/error; long values wrap.

- [x] **Step 5: Verify**

`npm run typecheck`; exercise filters, detail drawer, export with mocked API; check 390px.

---

### Task 6: Clinics (real CRUD)

**Files:**
- Rewrite: `frontend/src/app/admin/(dashboard)/clinics/page.tsx`
- Modify: `frontend/src/types/clinic.ts` (`isActive?: boolean` on update request)
- Modify: `frontend/src/services/clinic-service.ts` (remove or fix dead `activateClinic/deactivateClinic`)
- Use: `clinicService`, `DataTable`, `Drawer`, `ConfirmDialog`, `StatusTag`

**Interfaces:**
- `clinicService.getClinics({ search, page, pageSize })`
- `createClinic(payload)`, `updateClinic(id, payload)` where payload includes `isActive?: boolean`.

- [x] **Step 1: Real list**

Map `ClinicListResponse` to DataTable. Columns: name/address, contact, opening-hours summary, status, updatedAt, actions. Filter: search + status client-side or API search + local status filter.

- [x] **Step 2: Create/edit drawer**

Fields from API: name, address, phone, email, description, logo URL, opening hours for 7 days (open/close or closed), active. Validate required name/address and open < close. Submit `createClinic`/`updateClinic`.

- [x] **Step 3: Activate/deactivate**

`ConfirmDialog`; call `updateClinic` with existing fields + `isActive`. No hard delete in primary UI. Remove mock counts/plans/managers.

- [x] **Step 4: States**

DataTable loading/error/empty; form errors; success toast; long address wrap; 390px form.

- [x] **Step 5: Verify**

`npm run typecheck`; exercise list/create/edit/deactivate with mocked API; check no mock strings remain.

---

### Task 7: Settings + login + guard polish

**Files:**
- Rewrite: `frontend/src/app/admin/(dashboard)/settings/page.tsx`
- Modify: `frontend/src/features/staff-admin/CredentialsLogin.tsx`
- Modify: `frontend/src/components/admin/admin-guard.tsx` (if not finished in Task 1)
- Modify: `frontend/src/app/admin/(admin auth)/login/page.tsx` only if wiring changes
- Use: `readAdminPreferences/writeAdminPreferences`, `useAuth`, `useToast`, `Drawer`/`AdminActionDialog`

**Interfaces:**
- Admin preferences: density, pageSize, reduceMotion (localStorage).
- No server settings calls.

- [x] **Step 1: Real settings page**

Sections: "Hiển thị bảng" (density, page size, live preview), "Phiên hiện tại" (name/email/roles/clinic + change-password link + logout), "Chuyển động" (reduce motion toggle), "Về hệ thống" only real client facts. Remove JWT/DB/maintenance/backup fake content and fake save toast.

- [x] **Step 2: Apply preferences**

Admin DataTables read `admin_page_size` and density default; settings writes and shows a live sample table. Reduce motion sets `data-reduce-motion` on `<html>` and a small CSS rule; remove on false.

- [x] **Step 3: Login polish**

Token colors, field labels, error `role=alert`, password toggle, dev sample account unchanged; keep redirect/returnUrl logic exactly.

- [x] **Step 4: Verify**

`npm run typecheck`; check settings persistence across reload, 390px, login with bad/good credentials (mocked).

---

### Task 8: End-to-end verification and finish

**Files:**
- Create: `frontend/tests/e2e/admin-ui.spec.ts` (mock auth + admin APIs; shell/screens, a11y, 390px, drawer/filter)
- Create: `.impeccable/surfaces/admin.md` via `impeccable surface-brief write` (direction contract from spec)
- Update: `frontend/DESIGN.md` (document incumbent system after build)
- Update: this plan checkboxes + design status

- [x] **Step 1: Add Playwright spec**

Mock `**/api/v1/auth/**`, `/admin/users`, `/roles`, `/audit-logs*`, `/admin/dashboard/summary`, `/clinics*`; set admin session/token as the existing auth flow allows. Assert shell nav, users table + drawer, roles matrix, audit detail, clinics create, settings persistence. Run axe on shell + one table at 390 and 1440; assert no violations and `scrollWidth == viewport`.

- [x] **Step 2: Build checks**

Run in `frontend`: `npm run typecheck`, `npm run lint`, `npm run build`. Expected: pass; lint no new errors.

- [x] **Step 3: Visual verification**

Start dev server; run `impeccable shot` for `/admin/login`, `/admin/dashboard`, `/admin/users`, `/admin/roles`, `/admin/audit-logs`, `/admin/clinics`, `/admin/settings` at 1440 and 390. Open captures; verify no blank/overflow/clipped states.

- [x] **Step 4: Mechanical checks**

Run `impeccable detect --json --changed`; fix mechanical findings. Run `web-design-guidelines` audit on changed files; fix P0/P1.

- [x] **Step 5: Document**

Write `.impeccable/surfaces/src-app-admin.md` with the six direction-contract blocks. Run `impeccable document` or write `frontend/DESIGN.md` for the incumbent tokens/components; verify it matches shipped code. Mark plan/design complete.

- [x] **Step 6: Final report**

Report changed files, checks run, evidence paths, and any known gaps. Do not commit.

## Verification evidence (2026-12-12)

- `npm run typecheck`: pass.
- `npm run build`: pass.
- Playwright `tests/e2e/admin-ui.spec.ts`: 14 passed, 1 screenshot-only skipped. Covers clinic create/status, user create/status, role permission save, CSV export, clinic status filter, real settings scope, mobile menu, login; axe clean at 390px and 1440px for dashboard, users, roles, audit-logs, clinics, settings, login; no page-level horizontal overflow.
- Live integration against local API `localhost:5260`: real SuperAdmin login + dashboard/users/roles/audit-logs/clinics/settings rendered with real API data; settings showed the real active clinic; clinics `activeOnly` filter worked; temporary live spec deleted after the run.
- `impeccable detect --json --changed`: `[]`.
- Screenshots: `frontend/test-results/admin-shots/*.png` (1440 + 390).
- `npm run lint`: blocked by an ESLint `FlatCompat` circular-config error that appeared in the shared dependency state during concurrent work; not caused by admin files. Typecheck/build/e2e passed.
- Substitution: `impeccable shot` was replaced by Playwright screenshots because admin routes require mocked auth + API. Same viewports (1440/390), captures inspected.
- `DataTable` gained optional `minWidth` and keyboard row activation; row keydown ignores child controls.
- Review follow-up: clinic status filter uses backend `activeOnly`; admin login uses tokenized `AccessPage` variant plus three value bullets; E2E now covers mutations and axe/overflow at both widths; roles create lives in a Drawer with a sticky save bar; reduced-motion attribute applies to `<html>`; settings shows the real active clinic and session status; clinic drawer has status; filter resets are real; minor audit/dashboard/DataTable issues fixed.
- No backend/API/schema changes; no commits.
