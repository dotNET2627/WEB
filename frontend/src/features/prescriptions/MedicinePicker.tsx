"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Pill, Plus, Search } from "lucide-react";
import { medicineService, type Medicine } from "@/services/prescription-service";

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

export function useMedicineOptions() {
  const [items, setItems] = useState<Medicine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!revision) return;
    const controller = new AbortController();
    medicineService.list(controller.signal).then(result => {
      if (!controller.signal.aborted) setItems(result);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [revision]);

  const options = useMemo(() => items?.map(item => ({
    item, search: normalize(item.name + " " + item.category),
  })).sort((a, b) => a.item.name.localeCompare(b.item.name, "vi", { numeric: true })), [items]);

  return {
    options, failed,
    load: () => { if (!revision) setRevision(1); },
    retry: () => { setFailed(false); setRevision(value => value + 1); },
  };
}

type Props = {
  catalog: ReturnType<typeof useMedicineOptions>;
  selectedId: string | null;
  name: string;
  onPick: (item: Medicine) => void;
  onExternal: (name: string) => void;
};

export function MedicinePicker({ catalog, selectedId, name, onPick, onExternal }: Props) {
  const { options, failed, retry } = catalog;
  const id = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState<number | null>(null);
  const term = normalize(query.trim());
  const results = useMemo(() => options?.filter(option => option.search.includes(term)) ?? [], [options, term]);
  const active = highlight ?? (selectedId ? results.findIndex(option => option.item.id === selectedId) : 0);
  const current = results[active]?.item;
  const listId = id + "-options";

  function show() {
    catalog.load();
    setQuery("");
    setHighlight(null);
    setOpen(true);
  }

  function select(item: Medicine) {
    if (item.id !== selectedId) onPick(item);
    setOpen(false);
    input.current?.focus();
  }

  // Fixed positioning keeps the menu outside the table's scrollable area.
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = anchor.current!;
    const menu = popup.current!;
    const scrollArea = trigger.closest(".overflow-x-auto");
    const panel = trigger.closest(".overflow-y-auto");
    const dialog = trigger.closest('[role="dialog"]');
    function position() {
      const rect = trigger.getBoundingClientRect();
      const table = scrollArea?.getBoundingClientRect();
      const body = panel?.getBoundingClientRect();
      if ((body && (rect.bottom <= body.top || rect.top >= body.bottom)) ||
          (table && (rect.right <= table.left || rect.left >= table.right))) {
        setOpen(false);
        return;
      }
      const width = Math.min(Math.max(rect.width, 340), window.innerWidth - 24);
      const bounds = dialog?.getBoundingClientRect();
      const below = Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight) - rect.bottom - 16;
      const above = rect.top - Math.max(0, bounds?.top ?? 0) - 16;
      const flip = below < 220 && above > below;
      Object.assign(menu.style, {
        width: width + "px",
        left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) + "px",
        maxHeight: Math.min(350, flip ? above : below) + "px",
        top: flip ? "auto" : rect.bottom + 6 + "px",
        bottom: flip ? window.innerHeight - rect.top + 6 + "px" : "auto",
      });
    }
    position();
    const outside = (e: PointerEvent) => {
      if (!trigger.contains(e.target as Node) && !menu.contains(e.target as Node)) setOpen(false);
    };
    // Dismiss the list before the surrounding prescription dialog handles Escape.
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      input.current?.focus({ preventScroll: true });
      setOpen(false);
    }
    document.addEventListener("keydown", dismiss, true);
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      document.removeEventListener("keydown", dismiss, true);
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open && current) document.getElementById(listId + "-" + active)?.scrollIntoView({ block: "nearest" });
  }, [active, current, listId, open]);

  return (
    <div ref={anchor} className="relative" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
    }}>
      <div className={"flex items-center rounded-lg border bg-white transition-colors " +
        (open ? "border-teal-600 ring-2 ring-teal-600/15" : "border-slate-300 hover:border-teal-500 focus-within:border-teal-600")}>
        {selectedId && !open ? <Pill className="ml-3 size-4 shrink-0 text-teal-700" /> :
          <Search className="ml-3 size-4 shrink-0 text-slate-400" />}
        <input ref={input} type="text" role="combobox" aria-label="Tên thuốc" aria-expanded={open}
          aria-controls={open ? listId : undefined} aria-autocomplete="list" autoComplete="off"
          aria-activedescendant={open && current ? listId + "-" + active : undefined}
          className="min-w-0 flex-1 truncate bg-transparent px-2 py-2 text-sm outline-none placeholder:text-slate-400"
          placeholder={open ? "Tìm tên hoặc danh mục" : "Chọn thuốc"} maxLength={200}
          value={open ? query : name} title={name || undefined}
          onFocus={() => { if (!open) show(); }}
          onClick={() => { if (!open) show(); }}
          onChange={e => { if (!open) show(); setQuery(e.target.value); setHighlight(e.target.value.trim() ? 0 : null); }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) show();
              else if (results.length) setHighlight((active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (!open) show();
              else if (current) select(current);
            }
          }} />
        <button type="button" aria-label="Danh sách thuốc" aria-expanded={open} tabIndex={-1}
          onMouseDown={e => e.preventDefault()} onClick={() => {
            if (open) setOpen(false);
            else { input.current?.focus(); show(); }
          }} className="grid size-9 shrink-0 place-items-center rounded-r-lg text-slate-500 hover:bg-teal-50 hover:text-teal-800">
          <ChevronDown className={"size-4 transition-transform " + (open ? "rotate-180" : "")} />
        </button>
      </div>
      {open && (
        <div ref={popup} className="fixed z-[80] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-[0_10px_32px_rgba(15,23,42,0.16)]"
          onMouseDown={e => e.preventDefault()}>
          <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 text-xs font-medium text-slate-500">
            <span>{term ? "Kết quả tìm kiếm" : "Danh mục thuốc"}</span>
            {options && <span aria-live="polite">{results.length} loại thuốc</span>}
          </div>
          <div id={listId} role="listbox" aria-label="Thuốc trong danh mục" className="min-h-0 overflow-y-auto overscroll-contain p-1.5">
            {results.map(({ item }, index) => (
              <div key={item.id} id={listId + "-" + index} role="option" aria-selected={item.id === selectedId}
                className={"flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2.5 " +
                  (index === active ? "bg-teal-50 text-teal-950" : "text-slate-800 hover:bg-slate-50")}
                onPointerMove={e => { if (e.pointerType === "mouse") setHighlight(index); }}
                onClick={() => select(item)}>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-teal-100/70 text-teal-700">
                  {item.id === selectedId ? <Check className="size-4" /> : <Pill className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold break-words">{item.name}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{[item.category, item.route].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="max-w-24 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium break-words text-slate-600">{item.unit}</span>
              </div>
            ))}
            {!failed && !results.length && <div role="status" className="flex items-center justify-center gap-2 px-2 py-5 text-sm text-slate-500">
              {!options ? <><Loader2 className="size-4 animate-spin" />Đang tải thuốc…</> :
                term ? "Không tìm thấy thuốc phù hợp" : "Chưa có thuốc trong danh mục"}
            </div>}
          </div>
          {failed && <button type="button" onClick={retry} className="p-3 text-sm text-amber-800">Không tải được danh mục. Thử lại</button>}
          <button type="button" className="flex w-full shrink-0 items-center gap-2 border-t border-slate-100 px-3.5 py-3 text-sm font-medium text-teal-800 hover:bg-teal-50"
            onClick={() => { setOpen(false); onExternal(query.trim()); }}>
            <Plus className="size-4" /> Nhập thuốc ngoài kho
          </button>
        </div>
      )}
    </div>
  );
}
