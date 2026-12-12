"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ProductCard } from "@/components/product/ProductCard";
import { CATEGORY_PAGE_SIZE } from "@/lib/catalog/category-page";
import type { Product } from "@/types";

/**
 * Category shelf with progressive loading.
 *
 * The server renders the first page (so the page stays small and fast to
 * prerender — the biggest shelves carry thousands of products), and "Load
 * more" pulls the next page from /api/products. Follows the same pattern as
 * the homepage Explore Products grid.
 */

export function CategoryProducts({
  categorySlug,
  initialProducts,
  total,
}: {
  categorySlug: string;
  initialProducts: Product[];
  /** Products on the shelf in total, including the ones not yet loaded. */
  total: number;
}) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const fetchingRef = useRef(false);

  const hasMore = products.length < total;

  const loadMore = useCallback(async () => {
    if (fetchingRef.current || products.length >= total) return;
    fetchingRef.current = true;
    setLoading(true);
    try {
      const next = page + 1;
      const response = await fetch(
        `/api/products?category=${encodeURIComponent(categorySlug)}&page=${next}&limit=${CATEGORY_PAGE_SIZE}`,
      );
      const data = await response.json();
      if (Array.isArray(data.products) && data.products.length > 0) {
        setProducts((current) => {
          const seen = new Set(current.map((product) => product.id));
          return [...current, ...data.products.filter((product: Product) => !seen.has(product.id))];
        });
        setPage(next);
      }
    } finally {
      setLoading(false);
      fetchingRef.current = false;
    }
  }, [page, products.length, total, categorySlug]);

  // Reveal the next page when the reader reaches the end of the shelf.
  useEffect(() => {
    const sentinel = document.getElementById("category-products-sentinel");
    if (!sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      { rootMargin: "400px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  return (
    <>
      <div className="mt-7 flex items-center justify-between gap-3 sm:mt-9">
        <p className="text-[12px] text-muted">
          Showing {products.length} of {total} product{total === 1 ? "" : "s"}
        </p>
        <Link href="/search" className="text-[12px] font-medium text-navy hover:text-brand">
          View all products
        </Link>
      </div>

      {products.length ? (
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-9 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <p className="mt-10 bg-tile px-6 py-14 text-center text-[13px] text-muted">
          Products in this category are coming soon.
        </p>
      )}

      {hasMore ? (
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loading}
            className="h-12 rounded-[4px] bg-amber px-8 text-[14px] font-bold uppercase tracking-[0.16em] text-navy transition-colors hover:bg-amber-deep focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-amber disabled:opacity-60"
          >
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      ) : null}

      <div id="category-products-sentinel" className="h-10 w-full" aria-hidden="true" />
    </>
  );
}
