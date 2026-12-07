"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CampaignBanner } from "@/components/home/CampaignBanner";
import { ProductCard } from "@/components/product/ProductCard";
import type { Product, SiteContentData } from "@/types";

const PAGE_SIZE = 6;

export type SolarCategoryLink = {
  id: string;
  slug: string;
  name: string;
};

/**
 * The Best Selling section, branded for Solar System: the tall left banner
 * carries the Solar System category hierarchy (each entry ends with "+"), and
 * the six product cards start as the dynamic Solar System pool. Selecting a
 * category filters the cards to that category only, paginated six at a time
 * with a next/previous pair when the category holds more than six products.
 */
export function SolarBestSellingPanel({
  banner,
  categories,
  initialProducts,
}: {
  banner: SiteContentData["bestSelling"]["banner"];
  categories: SolarCategoryLink[];
  initialProducts: Product[];
}) {
  // Deep-link support: /#solar-panels opens the section already filtered. The
  // initial read happens in the state initializer (no cascading render).
  const [selectedSlug, setSelectedSlug] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const fromHash = window.location.hash.replace("#", "");
    return fromHash && categories.some((category) => category.slug === fromHash) ? fromHash : null;
  });
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(initialProducts.length);
  const [loading, setLoading] = useState(false);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const loadCategory = useCallback(async (slug: string | null, targetPage: number) => {
    setLoading(true);
    try {
      // Super slugs aggregate their children, so "solar-system" lists the whole
      // department paginated.
      const query = slug ? `category=${encodeURIComponent(slug)}` : "category=solar-system";
      const response = await fetch(`/api/products?${query}&page=${targetPage}&limit=${PAGE_SIZE}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (data?.products) {
        setProducts(data.products);
        setTotal(typeof data.total === "number" ? data.total : data.products.length);
        setPage(typeof data.page === "number" ? data.page : targetPage);
      }
    } catch {
      // Keep the current cards visible on failure; the section stays usable.
    } finally {
      setLoading(false);
    }
  }, []);

  // When the page is opened on a category hash, load that category's page one
// (deferred so the effect body itself performs no state updates).
  const initialSlug = selectedSlug;
  useEffect(() => {
    if (!initialSlug) return;
    const timer = setTimeout(() => void loadCategory(initialSlug, 1), 0);
    return () => clearTimeout(timer);
  }, [initialSlug, loadCategory]);

  const selectCategory = useCallback(
    (slug: string | null) => {
      setSelectedSlug(slug);
      void loadCategory(slug, 1);
    },
    [loadCategory],
  );

  const categoryLinks = useMemo(
    () => [
      { id: "all", slug: "", name: "Solar System Products" },
      ...categories.map((category) => ({ id: category.id, slug: category.slug, name: category.name })),
    ],
    [categories],
  );

  const isActive = (slug: string) => selectedSlug === (slug || null);

  const hierarchyButtons = (variant: "banner" | "chips") =>
    categoryLinks.map((link) => {
      const active = isActive(link.slug);
      if (variant === "banner") {
        return (
          <button
            key={link.id}
            type="button"
            onClick={() => selectCategory(link.slug || null)}
            aria-pressed={active}
            className={`flex w-full items-center justify-between gap-2 rounded-[4px] border px-4 py-2.5 text-[13px] font-semibold transition-colors ${
              active
                ? "border-amber bg-white text-navy shadow-[0_3px_12px_rgba(0,0,0,0.25)]"
                : "border-white/40 text-white/85 hover:border-white hover:bg-white/10 hover:text-white"
            }`}
          >
            <span className="truncate">{link.name}</span>
            <span
              className={`text-[15px] font-bold leading-none ${active ? "text-amber-deep" : "text-white/60"}`}
              aria-hidden="true"
            >
              +
            </span>
          </button>
        );
      }
      return (
        <button
          key={link.id}
          type="button"
          onClick={() => selectCategory(link.slug || null)}
          aria-pressed={active}
          className={`whitespace-nowrap rounded-[4px] border px-3.5 py-2 text-[12px] font-semibold transition-colors ${
            active ? "border-amber bg-amber text-navy" : "border-line text-muted hover:border-brand hover:text-brand"
          }`}
        >
          {link.name} <span aria-hidden="true">+</span>
        </button>
      );
    });

  return (
    <div className="flex flex-col gap-4">
      {/* Mobile access to the same hierarchy, above the cards. */}
      <div className="lg:hidden">
        <div className="overflow-x-auto rounded-[5px] border border-line bg-white px-4 py-3">
          <div className="flex flex-nowrap gap-4">{hierarchyButtons("chips")}</div>
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        {/* Left tall column: stretches to exactly the height of the card grid on
            its right (flex stretch), so it grows and shrinks with the six-card
            height instead of forcing its own. */}
        <div
          data-testid="solar-left-column"
          className="hidden lg:flex lg:w-[427px] lg:shrink-0 lg:flex-col"
        >
          <CampaignBanner
            banner={banner}
            tone="navy"
            className="flex-1"
            style={{ minHeight: 300 }}
          />
          <nav
            aria-label="Solar System categories"
            className="shrink-0 space-y-1.5 bg-[linear-gradient(180deg,#013B78_0%,#01264E_100%)] px-8 py-6 text-white"
          >
            {hierarchyButtons("banner")}
          </nav>
        </div>

        {/* The cards. Their height is what the left column matches. */}
        <div
          data-testid="solar-card-grid"
          className="grid flex-1 -mx-3 grid-cols-2 gap-1 lg:mx-0 lg:grid-cols-3 lg:gap-5"
        >
          {loading
            ? Array.from({ length: PAGE_SIZE }).map((_, index) => (
                <div key={`skeleton-${index}`} className="aspect-[148/105] animate-pulse rounded-[5px] bg-tile" />
              ))
            : products.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      </div>

      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-[12px] text-muted">
            Page {page} of {pages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loadCategory(selectedSlug, page - 1)}
              disabled={page <= 1 || loading}
              className="inline-flex h-9 items-center rounded-[4px] border border-line px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors enabled:hover:border-brand enabled:hover:text-brand disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => void loadCategory(selectedSlug, page + 1)}
              disabled={page >= pages || loading}
              className="inline-flex h-9 items-center rounded-[4px] bg-amber px-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-navy transition-colors enabled:hover:bg-amber-deep disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}