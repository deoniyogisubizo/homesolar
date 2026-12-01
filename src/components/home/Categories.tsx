"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { HOME_CATEGORY_COUNT, pickRandomCategories } from "@/lib/categories";
import type { Category } from "@/types";

const ROTATE_MS = 60_000;

export function Categories({ categories }: { categories: Category[] }) {
  // Keep the first render deterministic for hydration, then randomise.
  const [visible, setVisible] = useState(() => categories.slice(0, HOME_CATEGORY_COUNT));
  const poolRef = useRef(categories);

  useEffect(() => {
    poolRef.current = categories;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(pickRandomCategories(categories, HOME_CATEGORY_COUNT));
  }, [categories]);

  useEffect(() => {
    let active = true;
    let rotating = false;

    const rotate = async () => {
      if (!active || rotating) return;
      rotating = true;

      let pool = poolRef.current;
      try {
        const response = await fetch("/api/categories", { cache: "no-store" });
        if (response.ok) {
          const data = (await response.json()) as { categories?: Category[] };
          if (Array.isArray(data.categories)) {
            const nextPool = data.categories.filter((category) => category.showOnHome);
            poolRef.current = nextPool;
            pool = nextPool;
          }
        }
      } catch {
        // Keep rotating the last known categories if the refresh fails.
      } finally {
        rotating = false;
      }

      if (!active) return;

      setVisible((current) =>
        pool.length
          ? pickRandomCategories(
              pool,
              HOME_CATEGORY_COUNT,
              new Set(current.map((category) => category.id)),
            )
          : [],
      );
    };

    const timer = window.setInterval(() => {
      void rotate();
    }, ROTATE_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!visible.length) return null;

  return (
    <section aria-label="Browse categories">
      <div className="container-page grid grid-cols-1 gap-[22px] sm:grid-cols-3">
        {visible.map((category) => (
          <article key={category.id} className="group text-center">
            <Link href={`/category/${category.slug}`} className="block">
              <div className="relative h-[180px] overflow-hidden bg-tile sm:h-[215px]">
                <Image
                  src={category.image}
                  alt={category.name}
                  fill
                  sizes="(min-width: 1440px) 434px, 32vw"
                  className="object-cover"
                />
              </div>
            </Link>
            <div className="mt-5 sm:mt-7">
              <h3 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">
                <Link href={`/category/${category.slug}`}>{category.name}</Link>
              </h3>
              <div className="mt-2">
                <Link
                  href={`/search?q=${encodeURIComponent(category.name)}`}
                  className="category-view-all inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-4 py-1.5 text-[11px] font-semibold text-navy transition-colors"
                >
                  View all {category.name}
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
