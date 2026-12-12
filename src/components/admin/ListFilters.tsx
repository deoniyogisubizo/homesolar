"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export type ListFilterPill = {
  key: string;
  label: string;
  count?: number;
  /** URL patch applied when the pill is clicked; `null` clears that param. */
  patch: Record<string, string | null>;
  active: boolean;
  /** Static chips keep a count visible without acting as a filter. */
  static?: boolean;
};

export type ListFilterSelect = {
  param: string;
  ariaLabel: string;
  value?: string;
  options: Array<{ value: string; label: string }>;
};

export type ListFilterDate = {
  param: string;
  ariaLabel: string;
  value?: string;
};

export type ListFilterNumber = {
  param: string;
  ariaLabel: string;
  value?: string;
  placeholder?: string;
  step?: string;
};

/**
 * One filter row for every admin list page: debounced search, any number of
 * selects/date/number fields, and filter pills (with optional counts) that all
 * navigate through URL params — no "Apply filters" button. Each control keeps
 * the other params (including page size) so filters compose, and `page` is
 * always reset so a stale page number cannot pin you to an empty result.
 */
export function ListFilters({
  basePath,
  params,
  search,
  pills = [],
  selects = [],
  dates = [],
  numbers = [],
  children,
}: {
  basePath: string;
  /** Current filter values; every pill/field is applied on top of these. */
  params: Record<string, string | undefined>;
  search?: { param?: string; placeholder: string; ariaLabel: string };
  pills?: ListFilterPill[];
  selects?: ListFilterSelect[];
  dates?: ListFilterDate[];
  numbers?: ListFilterNumber[];
  /** Extra controls rendered between the fields and the pills. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const searchDebounce = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (searchDebounce.current) window.clearTimeout(searchDebounce.current);
    },
    [],
  );

  const buildHref = (patch: Record<string, string | null> = {}) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value) next.set(key, value);
    }
    next.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {search ? (
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-admin-muted"
            aria-hidden="true"
          />
          <input
            aria-label={search.ariaLabel}
            placeholder={search.placeholder}
            defaultValue={params[search.param ?? "q"] ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              if (searchDebounce.current) window.clearTimeout(searchDebounce.current);
              searchDebounce.current = window.setTimeout(() => {
                router.push(buildHref({ [search.param ?? "q"]: value.trim() || null }));
              }, 250);
            }}
            className="h-9 w-[240px] rounded-[6px] border border-admin-line bg-white pl-8 pr-3 text-[12px] text-ink placeholder:text-admin-muted focus:border-brand/50 focus:outline-none"
          />
        </div>
      ) : null}

      {selects.map((select) => (
        <select
          key={select.param}
          aria-label={select.ariaLabel}
          value={select.value ?? ""}
          onChange={(event) => router.push(buildHref({ [select.param]: event.target.value || null }))}
          className="h-9 rounded-[6px] border border-admin-line bg-white px-2.5 text-[12px] text-ink focus:outline-none"
        >
          {select.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ))}

      {dates.map((date) => (
        <input
          key={date.param}
          type="date"
          aria-label={date.ariaLabel}
          defaultValue={date.value ?? ""}
          onChange={(event) => router.push(buildHref({ [date.param]: event.target.value || null }))}
          className="h-9 rounded-[6px] border border-admin-line bg-white px-2.5 text-[12px] text-ink focus:outline-none"
        />
      ))}

      {numbers.map((number) => (
        <input
          key={number.param}
          type="number"
          aria-label={number.ariaLabel}
          placeholder={number.placeholder}
          step={number.step}
          defaultValue={number.value ?? ""}
          onChange={(event) => router.push(buildHref({ [number.param]: event.target.value || null }))}
          className="h-9 w-[110px] rounded-[6px] border border-admin-line bg-white px-2.5 text-[12px] text-ink placeholder:text-admin-muted focus:outline-none"
        />
      ))}

      {children}

      {pills.length ? (
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {pills.map((pill) => {
            const className = `inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors ${
              pill.active
                ? "border-navy bg-navy text-white"
                : pill.static
                  ? "border-admin-line bg-tile text-admin-muted"
                  : "border-admin-line bg-white text-ink hover:bg-tile"
            }`;
            const inner = (
              <>
                {pill.label}
                {pill.count != null ? (
                  <span className={pill.active ? "text-white/70" : "text-admin-muted"}>{pill.count}</span>
                ) : null}
              </>
            );
            if (pill.static) {
              return (
                <span key={pill.key} className={className}>
                  {inner}
                </span>
              );
            }
            return (
              <Link
                key={pill.key}
                href={buildHref(pill.patch)}
                aria-current={pill.active ? true : undefined}
                className={className}
              >
                {inner}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}