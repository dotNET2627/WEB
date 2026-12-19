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
      <main id="main-content" tabIndex={-1} className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)]">
        <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
            <Link href="/portal" className="inline-flex min-h-10 items-center gap-2 text-lg font-semibold tracking-tight text-[var(--color-text)]">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-primary)] text-xs font-bold text-white">
                DC
              </span>
              <span>{SITE.name}</span>
            </Link>
            {backHref && backLabel && (
              <Link href={backHref} className="ui-button text-sm">
                <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
              </Link>
            )}
          </div>
        </header>
        <div className="mx-auto grid max-w-5xl items-start gap-8 px-4 py-8 sm:px-8 sm:py-14 md:grid-cols-12 md:gap-10">
          <div className="md:col-span-5 md:pt-4">
            <span className="inline-flex items-center rounded-full bg-[var(--color-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--color-primary)]">
              {label}
            </span>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[var(--color-text)] sm:text-3xl">{title}</h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">{description}</p>
            {aside && <div className="mt-5 max-w-sm text-[length:var(--text-sm)] text-[var(--color-text)]">{aside}</div>}
          </div>
          <section
            aria-label={title}
            className={clsx(
              "min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-subtle)] sm:p-7 md:col-span-7",
              admin && "ring-1 ring-[var(--color-border)]"
            )}
          >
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
