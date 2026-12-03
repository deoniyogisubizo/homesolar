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
          <article
            key={category.id}
            className="group relative h-[280px] overflow-hidden rounded-[5px] bg-white sm:h-[300px]"
          >
            <Link
              href={`/category/${category.slug}`}
              aria-label={category.name}
              className="absolute inset-0 block"
            >
              <Image
                src={category.image}
                alt={category.name}
                fill
                sizes="(min-width: 1440px) 434px, 32vw"
                className="object-contain p-2 pb-8 transition-transform duration-300 group-hover:scale-[1.03] sm:p-3 sm:pb-8"
              />
            </Link>
            {/* Fades the photo into the text block at the bottom of the card. */}
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(7,21,39,0)_25%,rgba(7,21,39,0.7)_60%,rgba(7,21,39,0.97)_100%)]" />
            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
              <h3 className="line-clamp-2 text-[22px]! font-semibold! leading-tight! tracking-[-0.02em]! text-white sm:text-[26px]!">
                <Link
                  href={`/category/${category.slug}`}
                  className="transition-colors hover:text-amber"
                >
                  {category.name}
                </Link>
              </h3>
              <p className="mt-1.5 line-clamp-2 text-[14px]! leading-snug! text-white/85 sm:text-[16px]!">
                {category.description}
              </p>
              <div className="mt-2.5 flex justify-end">
                <Link
                  href={`/search?q=${encodeURIComponent(category.name)}`}
                  className="category-view-all inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white px-4 py-1.5 text-[12px] font-semibold text-navy transition-colors"
                >
                  View all {category.name}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
