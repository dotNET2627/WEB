"use client";

import React, { useEffect, useId, useRef } from "react";
import clsx from "clsx";
import { X } from "lucide-react";

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: "default" | "wide" | "full";
  placement?: "center" | "right"; // default: "center" (popup ở chính giữa màn hình)
}

export function Drawer({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  width = "default",
  placement = "center"
}: DrawerProps) {
  const titleId = useId();
  const descriptionId = useId();
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const drawerRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedElement = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previouslyFocusedElement.current = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusable = () => Array.from(drawerRef.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
    ) ?? []).filter((element) => element.getClientRects().length > 0 && element.tabIndex >= 0);
    const focusInitial = setTimeout(() => (focusable()[0] ?? drawerRef.current)?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent) {
      const panel = drawerRef.current;
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (!panel || dialogs[dialogs.length - 1] !== panel) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      const first = items[0];
      const last = items.at(-1);
      const active = document.activeElement;
      if (!first || !panel.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last ?? panel : first ?? panel).focus();
      } else if ((event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = oldOverflow;
      clearTimeout(focusInitial);
      if (previouslyFocusedElement.current?.isConnected) previouslyFocusedElement.current.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const isCenter = placement === "center";

  // Width classes according to placement
  const widthClass = width === "full" ? "max-w-[1280px]" : isCenter
    ? width === "wide"
      ? "max-w-[820px]"
      : "max-w-[580px]"
    : width === "wide"
      ? "max-w-[720px]"
      : "max-w-[560px]";

  return (
    <div
      className={clsx(
        "fixed inset-0 z-50 overflow-y-auto",
        isCenter
          ? "flex items-center justify-center p-4 sm:p-6"
          : "flex justify-end"
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/60 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal / Drawer Dialog Panel */}
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={clsx(
          "relative z-10 flex flex-col w-full bg-white bg-[var(--color-surface)] shadow-2xl overflow-hidden",
          isCenter
            ? "max-h-[90vh] border border-slate-200 border-[var(--color-border)] rounded-[var(--radius)] my-auto"
            : "h-full border-l border-slate-200 border-[var(--color-border)]",
          widthClass
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-slate-200 border-[var(--color-border)] bg-slate-50 bg-[var(--color-bg)] shrink-0">
          <div>
            <h2 id={titleId} className="text-[18px] font-semibold text-slate-900 text-[var(--color-text)] leading-snug">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1 text-[length:var(--text-sm)] text-slate-600 text-[var(--color-text-muted)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="grid size-11 shrink-0 place-items-center text-slate-500 text-[var(--color-text-muted)] hover:text-slate-800 hover:text-[var(--color-text)] hover:bg-slate-200/60 rounded-[var(--radius)] transition cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 bg-white bg-[var(--color-surface)]">
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 border-[var(--color-border)] bg-slate-50 bg-[var(--color-bg)] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// Aliases for semantic clarity across codebase
export const Modal = Drawer;
export const CenterModal = Drawer;
export type ModalProps = DrawerProps;
export type CenterModalProps = DrawerProps;
