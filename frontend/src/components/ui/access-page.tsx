import Link from "next/link";
import type { ReactNode } from "react";
import clsx from "clsx";
import { ArrowLeft } from "lucide-react";
import { SITE } from "@/config/site";

export function AccessPage({ label, title, description, backHref, backLabel, tone = "default", aside, children }: {
  label: string;
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
  tone?: "default" | "admin";
  aside?: ReactNode;
  children: ReactNode;
}) {
  const admin = tone === "admin";
  return (
    <>
      <a href="#main-content" className={clsx("sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:px-4 focus:py-3", admin ? "focus:bg-[var(--color-surface)] focus:text-[var(--color-primary)]" : "focus:bg-white focus:text-brand")}>
        Chuyển đến nội dung
      </a>
      <main id="main-content" tabIndex={-1} className={admin ? "min-h-screen bg-[var(--color-bg)] text-[var(--color-text)]" : "min-h-screen bg-white"}>
        <header className={clsx("border-b", admin ? "border-[var(--color-border)] bg-[var(--color-surface)]" : "border-slate-200")}>
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
            <Link href="/portal" className="inline-flex min-h-11 items-center text-lg font-semibold tracking-tight">{SITE.name}</Link>
            {backHref && backLabel && (
              <Link href={backHref} className="ui-button">
                <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
              </Link>
            )}
          </div>
        </header>
        <div className="mx-auto grid max-w-5xl gap-8 px-5 py-9 sm:px-8 sm:py-16 md:grid-cols-2 md:gap-12">
          <div>
            <p className={clsx("mb-3 text-sm font-semibold", admin ? "text-[var(--color-primary)]" : "text-brand")}>{label}</p>
            <h1 className={clsx("text-3xl font-semibold tracking-tight sm:text-4xl", admin ? "text-[var(--color-text)]" : "text-slate-900")}>{title}</h1>
            <p className={clsx("mt-3 max-w-sm text-sm leading-relaxed sm:text-base", admin ? "text-[var(--color-text-muted)]" : "text-slate-600")}>{description}</p>
            {aside && <div className="mt-5 max-w-sm text-[length:var(--text-sm)] text-[var(--color-text)]">{aside}</div>}
          </div>
          <section aria-label={title} className={clsx("min-w-0 border-t pt-7 md:border-t-0 md:border-l md:pl-10 md:pt-0", admin ? "border-[var(--color-border)]" : "border-slate-200")}>
            {children}
          </section>
        </div>
      </main>
    </>
  );
}

export function AccessLoading() {
  return <p className="mx-auto max-w-5xl px-5 py-10 text-sm text-[var(--color-text-muted)]" role="status">Đang tải trang…</p>;
}
