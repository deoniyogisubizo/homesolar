"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { ShowcaseIcon } from "@/components/home/marketplace/icons";
import { QuickActions } from "@/components/home/marketplace/QuickActions";
import type { ShowcasePromoSlide, ShowcaseQuickAction } from "@/lib/marketplace-showcase";

const AUTOPLAY_MS = 5000;

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return reduced;
}

/**
 * Promo carousel: autoplay that pauses on hover/focus, loops, supports swipe
 * and arrow keys, and stops entirely when the visitor prefers reduced motion.
 */
export function PromoCarousel({
  slides,
  quickActions,
}: {
  slides: ShowcasePromoSlide[];
  quickActions: ShowcaseQuickAction[];
}) {
  const [index, setIndex] = useState(0);
  const [imageIndex, setImageIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const touchStart = useRef<number | null>(null);
  const count = slides.length;
  const slide = slides[index];
  // A slide may carry a pool of real product photos to rotate through.
  const pool = slide.images?.length ? slide.images : [slide.image];
  const activeImage = pool[imageIndex % pool.length];

  // Advance both the slide and (when the slide has a pool) its product photo.
  useEffect(() => {
    if (paused || reducedMotion || (count < 2 && pool.length < 2)) return;
    const timer = window.setInterval(() => {
      setImageIndex((current) => current + 1);
      if (count > 1) setIndex((current) => (current + 1) % count);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion, count, pool.length]);

  const go = useCallback(
    (next: number) => {
      setIndex(((next % count) + count) % count);
      setImageIndex((current) => current + 1);
    },
    [count],
  );

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(index - 1);
    }
  };

  const onTouchStart = (event: React.TouchEvent) => {
    touchStart.current = event.touches[0]?.clientX ?? null;
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchStart.current;
    const end = event.changedTouches[0]?.clientX ?? null;
    touchStart.current = null;
    if (start === null || end === null) return;
    const delta = start - end;
    if (Math.abs(delta) < 40) return;
    go(index + (delta > 0 ? 1 : -1));
  };

  if (!count) return null;

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label="Featured promotions"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className="relative h-full overflow-hidden rounded-[12px] lg:h-[380px]"
      style={{ background: slide.gradient }}
    >
      <div className="flex h-full flex-col p-5 pr-14 lg:p-6 lg:pr-20">
        <h3 className="text-[22px] font-bold uppercase leading-[1.08] tracking-[-0.01em] text-white lg:text-[26px]">
          {slide.headline}
        </h3>

        <ul className="mt-3 flex flex-wrap gap-2">
          {slide.tags.map((tag) => (
            <li
              key={tag.label}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-white"
            >
              <ShowcaseIcon name={tag.icon} className="h-3 w-3" strokeWidth={2} />
              {tag.label}
            </li>
          ))}
        </ul>

        <div className="relative mt-4 min-h-0 flex-1">
          <Image
            key={activeImage}
            src={activeImage}
            alt={slide.alt}
            fill
            sizes="(min-width: 1024px) 320px, 90vw"
            className="object-contain"
          />
        </div>

        <Link
          href={slide.ctaHref}
          className="mt-4 inline-flex h-10 w-fit items-center gap-2 rounded-[8px] bg-white px-5 text-[11px] font-bold uppercase tracking-[0.14em] text-navy transition-colors hover:bg-amber hover:text-navy"
        >
          {slide.ctaLabel}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>

        {/* Dots: the active one is an elongated pill, the rest are circles. */}
        <div className="mt-4 flex items-center gap-1.5" role="tablist" aria-label="Choose promotion">
          {slides.map((entry, position) => {
            const active = position === index;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Promotion ${position + 1}: ${entry.headline}`}
                onClick={() => go(position)}
                className={`h-2 rounded-full transition-all duration-200 ${
                  active ? "w-6 bg-white" : "w-2 bg-white/45 hover:bg-white/70"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Desktop arrows, hidden from the a11y tree because the dots and the
          keyboard arrows already drive the carousel. */}
      <div className="absolute right-3 top-3 hidden flex-col gap-1 lg:flex">
        <button
          type="button"
          onClick={() => go(index - 1)}
          aria-label="Previous promotion"
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => go(index + 1)}
          aria-label="Next promotion"
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Floating quick actions sit on the card's right edge so they never
          collide with the site's fixed social rail at the viewport edge. */}
      <QuickActions actions={quickActions} />
    </div>
  );
}