"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CornerDownLeft, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { PriceTag } from "@/components/currency/Price";

/**
 * Smart search dialog.
 *
 * Opens from the header search box (click, or ⌘K / Ctrl+K anywhere) as a
 * centred modal and searches as the visitor types — no submit, no page jump.
 * The catalogue search behind it already forgives small typos (Atlas fuzzy),
 * and when a query still finds nothing this dialog answers with "did you
 * mean …?", the closest real catalogue terms, what other shoppers search and
 * the matching categories — it never dead-ends on "no products found".
 */

type SearchProduct = {
  id: string;
  name: string;
  slug: string;
  image: string;
  price: number | null;
  compareAtPrice: number | null;
  categoryName: string;
  categorySlug: string;
  stock: number;
};

type Suggestions = {
  correctedQuery: string | null;
  corrections: Array<{ from: string; to: string; frequency: number }>;
  popular: Array<{ query: string; count: number }>;
  categories: Array<{ name: string; slug: string }>;
};

const EMPTY_SUGGESTIONS: Suggestions = {
  correctedQuery: null,
  corrections: [],
  popular: [],
  categories: [],
};

/** Keystroke settle time before the request fires. */
const DEBOUNCE_MS = 250;
const RESULT_LIMIT = 6;

export function SmartSearchTrigger({
  placeholder,
  onClick,
  variant = "desktop",
  className,
}: {
  placeholder: string;
  onClick: () => void;
  /** "compact" is the slim mobile header field. */
  variant?: "desktop" | "compact";
  className?: string;
}) {
  const compact = variant === "compact";

  return (
    <div className={`group relative ${className ?? ""}`}>
      <button
        type="button"
        onClick={onClick}
        aria-label={placeholder}
        className={
          compact
            ? "flex h-11 w-full items-center gap-2.5 rounded-[6px] border border-line bg-white pl-3.5 pr-12 text-left outline-none transition-colors hover:border-navy/60 focus:border-brand"
            : "flex h-[52px] w-full items-center gap-3 rounded-[6px] border-2 border-navy/40 bg-white pl-4 pr-[56px] text-left shadow-[0_3px_14px_rgba(11,31,58,0.09)] outline-none transition-all hover:border-navy/60 focus:border-brand focus:shadow-[0_8px_24px_rgba(29,78,216,0.14)] focus:ring-4 focus:ring-brand/10 xl:pr-[104px]"
        }
      >
        <Search
          className={
            compact
              ? "h-[18px] w-[18px] shrink-0 text-navy"
              : "h-[18px] w-[18px] shrink-0 text-navy transition-colors group-hover:text-brand"
          }
          strokeWidth={compact ? 2.1 : 2.2}
        />
        <span
          className={
            compact
              ? "truncate text-[13px] font-semibold text-muted"
              : "truncate text-[13px] font-semibold text-muted xl:text-[14px]"
          }
        >
          {placeholder}
        </span>
      </button>

      {compact ? (
        /* Filters live on the search page; the icon jumps straight there. */
        <Link
          href="/search"
          aria-label="Filter products"
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-navy transition-colors hover:bg-tile"
        >
          <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </Link>
      ) : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-[5px] top-1/2 flex h-[42px] -translate-y-1/2 items-center rounded-[4px] bg-navy px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-white xl:px-4"
        >
          <ArrowRight className="h-[18px] w-[18px] xl:hidden" strokeWidth={2.2} />
          <span className="hidden xl:inline">Search</span>
        </span>
      )}
    </div>
  );
}

export function SmartSearchDialog({
  open,
  onClose,
  placeholder,
}: {
  open: boolean;
  onClose: () => void;
  placeholder: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultsController = useRef<AbortController | null>(null);
  const suggestionsController = useRef<AbortController | null>(null);
  const openedAt = useRef(0);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchProduct[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestions>(EMPTY_SUGGESTIONS);
  const [searching, setSearching] = useState(false);
  /** Which query the loaded results belong to, so a stale list never reads as
   * "no match" for the words currently in the box. */
  const [resultsQuery, setResultsQuery] = useState("");
  /** Trending products shown when a dead-end query has nothing to suggest. */
  const [fallbacks, setFallbacks] = useState<SearchProduct[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  const trimmed = query.trim();
  const hasQuery = trimmed.length >= 2;
  // Results are only read while a query is active: clearing the box leaves the
  // previous list in state, but it is simply not rendered.
  const visibleResults = hasQuery ? results : [];
  const settled = resultsQuery === trimmed;
  const showNoResults = hasQuery && settled && !searching && results.length === 0;

  const hasSuggestions =
    suggestions.correctedQuery !== null ||
    suggestions.corrections.length > 0 ||
    suggestions.popular.length > 0 ||
    suggestions.categories.length > 0;

  const close = useCallback(() => {
    setQuery("");
    setResults([]);
    setSuggestions(EMPTY_SUGGESTIONS);
    setActiveIndex(-1);
    onClose();
  }, [onClose]);

  // Scroll lock, escape-to-close and backdrop guard, same pattern as the
  // mobile menu drawer.
  useEffect(() => {
    if (!open) return;
    openedAt.current = Date.now();

    const previousOverflow = document.body.style.overflow;
    const previousOverflowX = document.documentElement.style.overflowX;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflowX = "hidden";
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 30);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.documentElement.style.overflowX = previousOverflowX;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  // Debounced live search: products and "did you mean" data in parallel.
  useEffect(() => {
    if (!open) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!hasQuery) {
      resultsController.current?.abort();
      suggestionsController.current?.abort();
      return;
    }

    // The effect only schedules the request: every state change happens in the
    // async callback below, so React never cascades a render from the effect
    // body (and a stale result list never reads as "no match" for the words
    // currently in the box).
    debounceRef.current = setTimeout(async () => {
      resultsController.current?.abort();
      suggestionsController.current?.abort();
      const resultsControllerNext = new AbortController();
      const suggestionsControllerNext = new AbortController();
      resultsController.current = resultsControllerNext;
      suggestionsController.current = suggestionsControllerNext;

      setSearching(true);
      try {
        const [productsResponse, suggestionsResponse] = await Promise.all([
          fetch(`/api/search?q=${encodeURIComponent(trimmed)}&limit=${RESULT_LIMIT}`, {
            signal: resultsControllerNext.signal,
          }),
          fetch(`/api/search/suggestions?q=${encodeURIComponent(trimmed)}`, {
            signal: suggestionsControllerNext.signal,
          }),
        ]);
        const productsData = await productsResponse.json();
        const suggestionsData = await suggestionsResponse.json();
        if (resultsControllerNext.signal.aborted) return;
        setResults(productsData.ok ? normalizeProducts(productsData.products) : []);
        setSuggestions(suggestionsData.ok ? normalizeSuggestions(suggestionsData) : EMPTY_SUGGESTIONS);
        setResultsQuery(trimmed);
      } catch {
        // Aborted by a newer keystroke burst, or a transport failure: the
        // newest request owns the view either way.
      } finally {
        if (!resultsControllerNext.signal.aborted) setSearching(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [open, trimmed, hasQuery]);

  useEffect(() => () => {
    resultsController.current?.abort();
    suggestionsController.current?.abort();
  }, []);

  // A dead-end query with nothing to suggest still shows something: the
  // trending shelf takes over so the dialog never ends on "not found".
  useEffect(() => {
    if (!open || !showNoResults || hasSuggestions) return;
    let cancelled = false;
    fetch("/api/products/trending?limit=3")
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled && data.ok) setFallbacks(normalizeProducts(data.products));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, showNoResults, hasSuggestions]);

  const goToProduct = useCallback(
    (slug: string) => {
      close();
      router.push(`/product/${slug}`);
    },
    [close, router],
  );

  const runSearch = useCallback(
    (value: string) => {
      close();
      router.push(`/search?q=${encodeURIComponent(value)}`);
    },
    [close, router],
  );

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((current) => {
        const next = event.key === "ArrowDown" ? current + 1 : current - 1;
        if (next < 0) return visibleResults.length - 1;
        if (next >= visibleResults.length) return 0;
        return next;
      });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const active = activeIndex >= 0 ? visibleResults[activeIndex] : undefined;
      if (active) goToProduct(active.slug);
      else if (trimmed) runSearch(trimmed);
    }
  };

  if (!open) return null;

  const hint = (
    <p className="px-5 py-4 text-[13px] text-muted">
      Start typing — results appear as you search.
    </p>
  );

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto p-4 pt-[8vh] sm:pt-[12vh]">
      <button
        type="button"
        aria-label="Close search"
        onClick={() => {
          if (Date.now() - openedAt.current < 400) return;
          close();
        }}
        className="fixed inset-0 touch-manipulation bg-navy/45 backdrop-blur-[1px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={placeholder}
        className="relative z-10 w-[min(720px,calc(100vw-2rem))] overflow-hidden rounded-[10px] border border-line bg-white shadow-[0_24px_70px_rgba(11,31,58,0.28)]"
      >
        {/* Search field */}
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <Search className="h-5 w-5 shrink-0 text-navy" strokeWidth={2.1} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            aria-autocomplete="list"
            aria-controls="smart-search-results"
            className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-ink outline-none placeholder:font-semibold placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {searching ? (
            <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-navy/25 border-t-navy" aria-hidden="true" />
          ) : null}
          <button
            type="button"
            onClick={close}
            aria-label="Close search"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-navy transition-colors hover:bg-tile"
          >
            <X className="h-5 w-5" strokeWidth={1.9} />
          </button>
        </div>

        {/* Quiet typo hint even when fuzzy search already found something */}
        {visibleResults.length > 0 && suggestions.correctedQuery ? (
          <button
            type="button"
            onClick={() => runSearch(suggestions.correctedQuery!)}
            className="flex w-full items-center gap-2 border-b border-line bg-brand-pale/60 px-5 py-2.5 text-left text-[13px] text-navy transition-colors hover:bg-brand-pale"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-brand" strokeWidth={2} />
            <span>
              Did you mean <span className="font-bold">{suggestions.correctedQuery}</span>?
            </span>
          </button>
        ) : null}

        {/* Results */}
        {visibleResults.length > 0 ? (
          <ul id="smart-search-results" role="listbox" className="max-h-[52vh] divide-y divide-line/70 overflow-y-auto overscroll-contain">
            {visibleResults.map((product, index) => (
              <li key={product.id} role="option" aria-selected={index === activeIndex}>
                <ResultRow
                  product={product}
                  active={index === activeIndex}
                  onActivate={() => setActiveIndex(index)}
                  onOpen={() => goToProduct(product.slug)}
                />
              </li>
            ))}
          </ul>
        ) : null}

        {/* Zero-result state: suggestions instead of "product not found" */}
        {showNoResults ? (
          <div className="max-h-[52vh] overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
            {suggestions.correctedQuery ? (
              <button
                type="button"
                onClick={() => runSearch(suggestions.correctedQuery!)}
                className="mb-3 flex w-full items-center gap-3 rounded-[8px] border border-brand/30 bg-brand-pale/60 px-4 py-3 text-left transition-colors hover:border-brand"
              >
                <Sparkles className="h-5 w-5 shrink-0 text-brand" strokeWidth={2} />
                <span>
                  <span className="block text-[12px] font-bold uppercase tracking-[0.1em] text-brand">Did you mean</span>
                  <span className="mt-0.5 block text-[15px] font-bold text-ink">{suggestions.correctedQuery}</span>
                </span>
                <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-brand" strokeWidth={2.2} />
              </button>
            ) : null}

            <p className="text-[13px] text-muted">
              We couldn&apos;t match <span className="font-semibold text-ink">{trimmed}</span> exactly — try one of these:
            </p>

            {suggestions.corrections.length > 0 ? (
              <SuggestionChips
                label="Closest matches in our catalogue"
                items={suggestions.corrections.slice(0, 6).map((correction) => correction.to)}
                onPick={runSearch}
              />
            ) : null}

            {suggestions.popular.length > 0 ? (
              <SuggestionChips
                label="Popular searches"
                items={suggestions.popular.map((entry) => entry.query)}
                onPick={runSearch}
              />
            ) : null}

            {suggestions.categories.length > 0 ? (
              <SuggestionChips
                label="Matching categories"
                items={suggestions.categories.map((category) => category.name)}
                onPick={runSearch}
              />
            ) : null}

            {suggestions.corrections.length === 0 && suggestions.popular.length === 0 && suggestions.categories.length === 0 ? (
              <div className="mt-1 space-y-2">
                <p className="text-[13px] text-muted">
                  Try a shorter word, a model number (like &ldquo;BC547&rdquo; or &ldquo;ESP32&rdquo;), or start
                  from what other shoppers look for.
                </p>
                {fallbacks.length > 0 ? (
                  <ul className="divide-y divide-line/70 overflow-hidden rounded-[8px] border border-line">
                    {fallbacks.map((product) => (
                      <li key={product.id}>
                        <ResultRow
                          product={product}
                          active={false}
                          onActivate={() => {}}
                          onOpen={() => goToProduct(product.slug)}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Link
                  href="/search"
                  onClick={close}
                  className="inline-flex h-11 items-center rounded-[6px] bg-navy px-5 text-[13px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-brand"
                >
                  Browse all products
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Idle state before typing */}
        {!hasQuery && !searching ? (
          <div className="max-h-[52vh] overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
            {hint}
            {suggestions.popular.length > 0 ? (
              <SuggestionChips
                label="Popular searches"
                items={suggestions.popular.map((entry) => entry.query)}
                onPick={runSearch}
              />
            ) : null}
            <Link
              href="/search"
              onClick={close}
              className="mt-3 inline-flex h-11 items-center rounded-[6px] border border-line px-5 text-[13px] font-bold uppercase tracking-[0.12em] text-navy transition-colors hover:border-brand hover:text-brand"
            >
              Browse all products
            </Link>
          </div>
        ) : null}

        {/* Footer */}
        {visibleResults.length > 0 ? (
          <div className="border-t border-line bg-tile/60 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => runSearch(trimmed)}
              className="flex w-full items-center justify-between rounded-[6px] px-1 py-1 text-left text-[13px] font-semibold text-navy transition-colors hover:text-brand"
            >
              See all results for &ldquo;{trimmed}&rdquo;
              <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

function ResultRow({
  product,
  active,
  onActivate,
  onOpen,
}: {
  product: SearchProduct;
  active: boolean;
  onActivate: () => void;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onMouseEnter={onActivate}
      onClick={onOpen}
      className={`flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors sm:px-5 ${
        active ? "bg-brand-pale/70" : "hover:bg-tile"
      }`}
    >
      <span className="h-12 w-12 shrink-0 overflow-hidden rounded-[6px] border border-line bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- catalogue URLs are already sized by Cloudinary */}
        <img src={product.image} alt="" className="h-full w-full object-contain" loading="lazy" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold text-ink">{product.name}</span>
        <span className="mt-0.5 block truncate text-[12px] text-muted">
          {product.categoryName || "Solar store"}
          {product.stock > 0 ? " · In stock" : " · Out of stock"}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <PriceTag price={product.price} />
        {product.compareAtPrice && product.price != null && product.compareAtPrice > product.price ? (
          <span className="mt-0.5 block text-[11px] font-medium text-muted line-through">
            {new Intl.NumberFormat("en-US").format(product.compareAtPrice)}
          </span>
        ) : null}
      </span>
      {active ? <CornerDownLeft className="h-4 w-4 shrink-0 text-muted" strokeWidth={2} /> : null}
    </button>
  );
}

function SuggestionChips({
  label,
  items,
  onPick,
}: {
  label: string;
  items: string[];
  onPick: (value: string) => void;
}) {
  const unique = [...new Set(items.filter(Boolean))];
  if (unique.length === 0) return null;

  return (
    <div className="mt-3">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {unique.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onPick(item)}
            className="inline-flex h-9 items-center rounded-full border border-line bg-white px-3.5 text-[13px] font-semibold text-navy transition-colors hover:border-brand hover:bg-brand-pale"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The search API returns lean product documents; pick the fields the card needs. */
function normalizeProducts(products: unknown): SearchProduct[] {
  if (!Array.isArray(products)) return [];
  return products.flatMap((entry) => {
    const product = entry as Record<string, unknown>;
    const name = typeof product.name === "string" ? product.name : "";
    const slug = typeof product.slug === "string" ? product.slug : "";
    if (!name || !slug) return [];
    const category = (product.category ?? null) as { name?: string; slug?: string } | string | null;
    const id = typeof product._id === "string" ? product._id : typeof product.id === "string" ? product.id : slug;
    const stock = typeof product.stock === "number" ? product.stock : 0;
    return [
      {
        id,
        name,
        slug,
        image: typeof product.image === "string" ? product.image : "/logo/image-coming-soon-placeholder.webp",
        price: typeof product.price === "number" ? product.price : null,
        compareAtPrice: typeof product.compareAtPrice === "number" ? product.compareAtPrice : null,
        categoryName: typeof category === "object" && category ? category.name ?? "" : "",
        categorySlug: typeof category === "object" && category ? category.slug ?? "" : "",
        stock,
      },
    ];
  });
}

function normalizeSuggestions(data: Record<string, unknown>): Suggestions {
  const corrections = Array.isArray(data.corrections) ? data.corrections : [];
  const popular = Array.isArray(data.popular) ? data.popular : [];
  const categories = Array.isArray(data.categories) ? data.categories : [];
  return {
    correctedQuery: typeof data.correctedQuery === "string" ? data.correctedQuery : null,
    corrections: corrections.flatMap((entry) => {
      const correction = entry as { from?: string; to?: string; frequency?: number };
      return typeof correction.to === "string"
        ? [{ from: correction.from ?? "", to: correction.to, frequency: correction.frequency ?? 0 }]
        : [];
    }),
    popular: popular.flatMap((entry) => {
      const item = entry as { query?: string; count?: number };
      return typeof item.query === "string" ? [{ query: item.query, count: item.count ?? 0 }] : [];
    }),
    categories: categories.flatMap((entry) => {
      const item = entry as { name?: string; slug?: string };
      return typeof item.name === "string" ? [{ name: item.name, slug: item.slug ?? "" }] : [];
    }),
  };
}