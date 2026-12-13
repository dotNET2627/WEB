"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Search, Loader2, X, ChevronDown, ChevronUp } from "lucide-react";

interface Option<T> {
  value: string;
  label: string;
  data?: T;
}

interface SearchableSelectProps<T> {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  searchFn: (query: string) => Promise<Option<T>[]>;
  getOptionLabel: (option: Option<T>) => React.ReactNode;
  getOptionKey: (option: Option<T>) => string;
  initialOptions?: Option<T>[];
  minSearchLength?: number;
  debounceMs?: number;
  maxResults?: number;
}

export function SearchableSelect<T>({
  value,
  onChange,
  placeholder = "Tìm kiếm...",
  disabled = false,
  className = "",
  searchFn,
  getOptionLabel,
  getOptionKey,
  initialOptions = [],
  minSearchLength = 0,
  debounceMs = 300,
  maxResults = 20,
}: SearchableSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [options, setOptions] = useState<Option<T>[]>(initialOptions);
  const [loading, setLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Callers usually pass inline functions/arrays; keep the latest in refs so the
  // debounced search callback stays stable instead of re-arming on every render.
  const searchFnRef = useRef(searchFn);
  const initialOptionsRef = useRef(initialOptions);
  useEffect(() => { searchFnRef.current = searchFn; }, [searchFn]);
  useEffect(() => { initialOptionsRef.current = initialOptions; }, [initialOptions]);

  // Load initial options if value is set but not in options
  useEffect(() => {
    if (value && !options.some((opt) => opt.value === value)) {
      // Keep the current value even if not in options
    }
  }, [value, options]);

  // Debounced search
  const performSearch = useCallback(
    async (query: string) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);

      debounceRef.current = setTimeout(async () => {
        if (query.length < minSearchLength) {
          // Keep current options when the box is cleared, so the selected label survives.
          if (initialOptionsRef.current.length) setOptions(initialOptionsRef.current);
          return;
        }

        setLoading(true);
        try {
          const results = await searchFnRef.current(query);
          setOptions(results.slice(0, maxResults));
          setHighlightedIndex(-1);
        } catch (error) {
          console.error("Search error:", error);
          setOptions([]);
        } finally {
          setLoading(false);
        }
      }, debounceMs);
    },
    [minSearchLength, debounceMs, maxResults]
  );

  useEffect(() => {
    performSearch(searchQuery);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchQuery, performSearch]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen) return;

      switch (event.key) {
        case "ArrowDown":
          event.preventDefault();
          setHighlightedIndex((prev) => Math.min(prev + 1, options.length - 1));
          break;
        case "ArrowUp":
          event.preventDefault();
          setHighlightedIndex((prev) => Math.max(prev - 1, -1));
          break;
        case "Enter":
          event.preventDefault();
          if (highlightedIndex >= 0 && options[highlightedIndex]) {
            onChange(options[highlightedIndex].value);
            setIsOpen(false);
            setSearchQuery("");
            setHighlightedIndex(-1);
          }
          break;
        case "Escape":
          setIsOpen(false);
          setSearchQuery("");
          setHighlightedIndex(-1);
          break;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, options, highlightedIndex, onChange]);

  const selectedOption = options.find((opt) => opt.value === value);
  const displayValue = selectedOption ? getOptionLabel(selectedOption) : placeholder;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newQuery = e.target.value;
    setSearchQuery(newQuery);
    // Don't call onChange here - only when option is selected
  };

  const handleInputFocus = () => {
    if (!disabled) setIsOpen(true);
  };

  const handleOptionClick = (optionValue: string) => {
    onChange(optionValue);
    setIsOpen(false);
    setSearchQuery("");
    setHighlightedIndex(-1);
    inputRef.current?.blur();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setSearchQuery("");
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
          <Search className="h-4 w-4" />
        </div>
        <input
          ref={inputRef}
          type="text"
          value={searchQuery || (selectedOption ? getOptionLabel(selectedOption) as string : "")}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onClick={(e) => e.stopPropagation()}
          placeholder={!selectedOption ? placeholder : ""}
          disabled={disabled}
          className="w-full pl-10 pr-10 py-2 text-sm border border-[var(--border)] bg-[var(--background)] rounded-lg focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls="searchable-select-options"
        />
        {value && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-8 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded"
            aria-label="Xóa lựa chọn"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      </div>

      {isOpen && (
        <div
          id="searchable-select-options"
          className="absolute z-50 mt-1 w-full max-h-60 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg"
          role="listbox"
        >
          {loading && (
            <div className="flex items-center justify-center py-4 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Đang tìm kiếm...
            </div>
          )}

          {!loading && options.length === 0 && (
            <div className="py-4 px-3 text-center text-sm text-slate-500">
              {searchQuery.length >= minSearchLength ? "Không tìm thấy kết quả" : "Nhập từ khóa để tìm kiếm"}
            </div>
          )}

          {!loading && options.length > 0 && (
            <ul className="py-1" role="presentation">
              {options.map((option, index) => (
                <li key={getOptionKey(option)} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={option.value === value}
                    aria-current={option.value === value ? "true" : undefined}
                    onClick={() => handleOptionClick(option.value)}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={`w-full px-3 py-2 text-sm text-left transition-colors ${
                      index === highlightedIndex
                        ? "bg-brand-soft text-brand"
                        : option.value === value
                        ? "bg-brand-soft/50 text-brand"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {getOptionLabel(option)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}