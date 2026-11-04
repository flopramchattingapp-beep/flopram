"use client";

import { InputHTMLAttributes, useRef } from "react";
import { Search, X } from "lucide-react";

interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
}

/**
 * The one search input everywhere: glass pill, icon, clear button,
 * 44px touch target, no iOS focus-zoom (16px text).
 */
export default function SearchField({ value, onChange, onClear, className = "", ...rest }: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      className={`flex items-center gap-2 px-4 min-h-[44px] rounded-full bg-white/[0.06] border border-white/[0.08] focus-within:border-white/25 focus-within:bg-white/[0.08] transition-colors ${className}`}
    >
      <Search className="w-4 h-4 text-white/40 flex-shrink-0" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 min-w-0 bg-transparent text-ink-primary text-sm placeholder:text-white/30 focus:outline-none"
        {...rest}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange("");
            onClear?.();
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-white/60 hover:text-ink-primary active:scale-95 transition-all flex-shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
