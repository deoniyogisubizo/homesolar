"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * Progressive disclosure for long admin forms: optional fields sit behind a
 * single collapsed row so the common case (name, price, stock, publish) stays
 * a short form, while nothing is removed.
 */
export function AdvancedFields({
  label,
  hint,
  children,
  defaultOpen = false,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="mt-4 overflow-hidden rounded-[6px] border border-admin-line bg-tile/40">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-tile/70"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-admin-muted" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-admin-muted" aria-hidden="true" />
          )}
          <span className="truncate text-[12px] font-medium text-ink">{label}</span>
          {hint ? <span className="truncate text-[11px] text-admin-muted">{hint}</span> : null}
        </span>
        <span className="shrink-0 text-[11px] font-medium text-admin-muted">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <div className="space-y-4 border-t border-admin-line px-3 py-4">
          {children}
        </div>
      ) : null}
    </div>
  );
}