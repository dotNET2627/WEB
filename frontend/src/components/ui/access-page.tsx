import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { SITE } from "@/config/site";

export function AccessPage({ label, title, description, backHref = "/portal", backLabel = "Trang chủ", children }: {
  label: string;
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
}) {
  return (
    <>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
        Chuyển đến nội dung
      </a>
      <main id="main-content" tabIndex={-1} className="min-h-screen bg-white">
        <header className="border-b border-slate-200">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
            <Link href="/portal" className="inline-flex min-h-11 items-center text-lg font-semibold tracking-tight">{SITE.name}</Link>
            <Link href={backHref} className="ui-button">
              <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
            </Link>
          </div>
        </header>
        <div className="mx-auto grid max-w-5xl gap-8 px-5 py-9 sm:px-8 sm:py-16 md:grid-cols-2 md:gap-12">
          <div>
            <p className="mb-3 text-sm font-semibold text-brand">{label}</p>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-600 sm:text-base">{description}</p>
          </div>
          <section aria-label={title} className="min-w-0 border-t border-slate-200 pt-7 md:border-t-0 md:border-l md:pl-10 md:pt-0">
            {children}
          </section>
        </div>
      </main>
    </>
  );
}

export function AccessLoading() {
  return <p className="mx-auto max-w-5xl px-5 py-10 text-sm text-slate-600" role="status">Đang tải trang…</p>;
}
