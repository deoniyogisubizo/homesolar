"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HeroSideProduct } from "@/components/home/HeroSideProduct";
import { isSmallPartCategorySlug } from "@/lib/catalog/small-parts";
import type { Category, HeroProduct, SiteContentData } from "@/types";

// Keep in sync with the hero-progress animation duration in globals.css.
const SLIDE_INTERVAL = 5000;

type HeroSlide = {
  key: string;
  image: string;
  imageAlt: string;
  eyebrow: string;
  titleStrong: string;
  titleLight: string;
  subtitle: string;
  cta: { label: string; href: string };
  categoryId?: string;
  categoryName?: string;
};

type SideSelection = {
  categoryKey: string;
  product: HeroProduct;
};

export function Hero({
  hero,
  categories,
  productsByCategory,
}: {
  hero: SiteContentData["hero"];
  categories: Category[];
  productsByCategory: Record<string, HeroProduct[]>;
}) {
  // Mobile is the "quiet" hero: shorter fades, no Ken Burns zoom, and only the
  // Solar System department slide. Set after mount so hydration matches the
  // server-rendered desktop slide set.
  const [isMobile, setIsMobile] = useState(false);

  // The copy card straddles the banner's bottom edge by exactly half of its
  // own height, so the overlap stays at 50% no matter how tall the active
  // slide's copy makes the card. Measured (not a fixed -98px) because the
  // card grows and shrinks between slides.
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardOverlap, setCardOverlap] = useState(0);

  useLayoutEffect(() => {
    const node = cardRef.current;
    if (!node) return;

    const measure = () => setCardOverlap(node.offsetHeight / 2);
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const slides = useMemo<HeroSlide[]>(() => {
    const first: HeroSlide = {
      key: "hero",
      image: hero.image,
      imageAlt: hero.imageAlt || "Solar panels on a home",
      eyebrow: hero.eyebrow,
      titleStrong: hero.titleStrong,
      titleLight: hero.titleLight,
      subtitle: hero.subtitle,
      cta: hero.cta,
    };

    // Desktop cycles through every shoppable category. Mobile stays solar-led:
    // only the Solar System family rides along, so the small-screen carousel
    // never drifts into the electronics components aisle.
    // Small-part categories (accessories, resistors, ICs...) are not part of
    // the rotation either: the carousel shows the main product groups only.
    const categorySlides = categories
      .filter((category) => category.bannerImage || category.image)
      .filter((category) => !isSmallPartCategorySlug(category.slug))
      .filter((category) => !isMobile || category.parentSlug === "solar-system")
      .map<HeroSlide>((category) => ({
        key: `category-${category.id}`,
        image: category.bannerImage || category.image,
        imageAlt: `${category.name} solar solutions`,
        eyebrow: "SHOP BY CATEGORY",
        titleStrong: category.name,
        titleLight: "",
        subtitle: category.description,
        cta: { label: `Explore ${category.name}`, href: `/category/${category.slug}` },
        categoryId: category.id,
        categoryName: category.name,
      }));

    return [first, ...categorySlides];
  }, [hero, categories, isMobile]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [progressCycle, setProgressCycle] = useState(0);
  const [sideSelection, setSideSelection] = useState<SideSelection | null>(() => {
    const pool = Object.values(productsByCategory).flat().slice(0, 5);
    return pool[0] ? { categoryKey: "all", product: pool[0] } : null;
  });
  const sideUsed = useRef<Set<string>>(new Set(sideSelection ? [sideSelection.product.id] : []));

  const pickSideProduct = useCallback(
    (categoryId: string | null): SideSelection | null => {
      const categoryKey = categoryId ?? "all";
      const pool = categoryId
        ? productsByCategory[categoryId] ?? []
        : Object.values(productsByCategory).flat().slice(0, 5);
      if (!pool.length) return null;

      let candidates = pool.filter((product) => !sideUsed.current.has(product.id));
      if (!candidates.length) {
        // Every product in this pool has been shown; start a fresh pass for it.
        for (const product of pool) sideUsed.current.delete(product.id);
        candidates = pool;
      }

      const product = candidates[Math.floor(Math.random() * candidates.length)];
      sideUsed.current.add(product.id);
      return { categoryKey, product };
    },
    [productsByCategory],
  );

  const showSlide = useCallback(
    (index: number) => {
      setActiveIndex(index);
      setProgressCycle((cycle) => cycle + 1);
      setSideSelection(pickSideProduct(slides[index]?.categoryId ?? null));
    },
    [pickSideProduct, slides],
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // Mobile is the "quiet" hero: shorter fades, no Ken Burns zoom, and only the
  // Solar System department slide. Set after mount so hydration matches the
  // server-rendered desktop slide set.
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (slides.length < 2 || paused || reducedMotion) return;
    const nextIndex = (activeIndex + 1) % slides.length;
    const timer = window.setTimeout(() => showSlide(nextIndex), SLIDE_INTERVAL);
    return () => window.clearTimeout(timer);
  }, [activeIndex, progressCycle, paused, reducedMotion, showSlide, slides.length]);

  const pause = () => setPaused(true);
  const resume = () => {
    setPaused(false);
    setProgressCycle((cycle) => cycle + 1);
  };

  const activeSlide = slides[activeIndex] ?? slides[0];
  const activeCategoryId = activeSlide?.categoryId ?? null;
  const sideImage = activeSlide?.categoryName ? activeSlide.image : hero.sideImage;
  const sideKey = activeSlide?.categoryId ?? "all";
  const sideEyebrow = activeSlide?.categoryName ? "Featured Collection" : hero.sideEyebrow;
  const sideTitle = activeSlide?.categoryName ?? hero.sideTitle;
  const sideTitleAccent = activeSlide?.categoryName ? "Collection" : hero.sideTitleAccent;
  const sideSubtitle = activeSlide?.categoryName
    ? activeSlide.subtitle || `Explore our ${activeSlide.categoryName.toLowerCase()} range.`
    : hero.sideSubtitle;

  const sideProducts = useMemo(() => {
    if (activeCategoryId) {
      return productsByCategory[activeCategoryId] ?? [];
    }
    return Object.values(productsByCategory).flat().slice(0, 5);
  }, [activeCategoryId, productsByCategory]);

  const sideProduct =
    sideSelection?.categoryKey === sideKey &&
    sideProducts.some((product) => product.id === sideSelection.product.id)
      ? sideSelection.product
      : sideProducts[0] ?? null;

  return (
    <section
      className="relative"
      aria-roledescription="carousel"
      aria-label="Featured solar solutions"
    >
      <div className="container-page">
        <div className="grid overflow-visible lg:grid-cols-[minmax(0,1fr)_437px] lg:gap-4">
          <div className="relative">
            {/* Banner image layer. The copy card below deliberately breaks out
                of its bottom edge, so the banner stays clipped while the card
                is free to overflow it. */}
            <div className="relative h-[300px] overflow-hidden rounded-2xl bg-navy sm:h-[360px] lg:h-[514px] lg:rounded-none">
              {slides.map((slide, index) => {
                const isActive = index === activeIndex;

                return (
                  <div
                    key={slide.key}
                    className={`absolute inset-0 ${
                      isMobile
                        ? "transition-opacity duration-300 ease-out"
                        : "transition-[opacity,transform] duration-[1100ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                    } ${isActive ? "z-10 scale-100 opacity-100" : isMobile ? "z-0 opacity-0" : "z-0 scale-[1.06] opacity-0"}`}
                    aria-hidden={!isActive}
                    role="group"
                    aria-roledescription="slide"
                    aria-label={`${index + 1} of ${slides.length}`}
                  >
                    <Image
                      src={slide.image}
                      alt={slide.imageAlt}
                      fill
                      priority={index === 0}
                      sizes="(min-width: 1440px) 890px, 65vw"
                      className={`object-cover ${
                        isActive && !reducedMotion
                          ? "animate-[hero-ken-burns_7000ms_ease-out_forwards] lg:animate-none"
                          : ""
                      } lg:transition-transform lg:duration-[6000ms] lg:ease-out ${
                        isActive && !reducedMotion ? "lg:scale-[1.04]" : "lg:scale-100"
                      }`}
                    />
                    <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(11,31,58,0.06)_0%,rgba(11,31,58,0.16)_38%,rgba(11,31,58,0.54)_100%)]" />
                    {/* Depth where the copy card overlaps the banner's foot. */}
                    <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[linear-gradient(180deg,rgba(11,31,58,0)_0%,rgba(11,31,58,0.35)_100%)] lg:hidden" />
                  </div>
                );
              })}

              {/* Eyebrow rides on the banner as a glass pill on mobile; from lg
                  up the copy card carries it, right-aligned, as before. */}
              {slides.map((slide, index) => (
                <div
                  key={`eyebrow-${slide.key}`}
                  aria-hidden="true"
                  className={`absolute left-5 top-5 z-20 lg:hidden ${index === activeIndex ? "" : "hidden"}`}
                >
                  <span className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-white backdrop-blur">
                    {slide.eyebrow}
                  </span>
                </div>
              ))}

              {slides.length > 1 ? (
                <div className="absolute right-4 top-4 z-20 flex items-center gap-2 lg:left-9 lg:right-auto lg:top-auto lg:bottom-5">
                  {slides.map((slide, index) => (
                    <button
                      key={slide.key}
                      type="button"
                      onClick={() => showSlide(index)}
                      aria-label={`Show slide ${index + 1}: ${slide.categoryName || "Featured"}`}
                      aria-current={index === activeIndex ? "true" : undefined}
                      className={`h-[3px] rounded-full transition-all duration-500 ${
                        index === activeIndex ? "w-8 bg-amber lg:bg-white" : "w-4 bg-white/45 hover:bg-white/75"
                      }`}
                    />
                  ))}
                </div>
              ) : null}

              {slides.length > 1 && !reducedMotion ? (
                <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[4px] bg-white/25 lg:bottom-0 lg:top-auto" aria-hidden="true">
                  <div
                    key={`hero-progress-${activeIndex}-${progressCycle}`}
                    data-hero-progress
                    className="h-full w-full origin-left bg-amber shadow-[0_0_12px_rgba(245,158,11,0.75)] animate-[hero-progress_5s_linear_forwards]"
                    style={{ animationPlayState: paused ? "paused" : "running" }}
                  />
                </div>
              ) : null}
            </div>

            {/* Copy card. On mobile it straddles the banner's bottom edge by
                half its own height (measured below, `-mt-12` is only the
                pre-measurement default) and centres its copy; from lg up it
                returns to the plain white overlay at the banner's top right. */}
            <div
              ref={cardRef}
              className="relative z-20 mx-4 mt-[var(--hero-card-overlap)] rounded-2xl border border-line/60 bg-white/95 p-5 text-center shadow-[0_18px_40px_rgba(11,31,58,0.18)] backdrop-blur sm:mx-5 lg:absolute lg:inset-auto lg:right-10 lg:top-[42px] lg:mx-0 lg:mt-0 lg:max-w-[520px] lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:text-right lg:shadow-none lg:backdrop-blur-none"
              style={
                {
                  // -48px before the first measurement (SSR paint), then half
                  // the card's real height. `lg:mt-0` keeps desktop untouched.
                  "--hero-card-overlap": cardOverlap ? `-${cardOverlap}px` : "-3rem",
                } as React.CSSProperties
              }
            >
              {slides.map((slide, index) => {
                const isActive = index === activeIndex;
                const Heading = index === 0 ? "h1" : "h2";

                return (
                  <div
                    key={slide.key}
                    aria-hidden={!isActive}
                    className={`transition-all duration-700 ${
                      isActive
                        ? "relative translate-y-0 opacity-100 delay-150 animate-[hero-card-in_450ms_ease-out] lg:animate-none"
                        : "pointer-events-none absolute inset-0 translate-y-4 opacity-0"
                    }`}
                  >
                    <div className="hidden text-[12px] font-medium uppercase tracking-[0.22em] text-white/90 lg:block">
                      {slide.eyebrow}
                    </div>
                    <Heading className="mt-2 font-semibold leading-[1.06] tracking-[-0.03em] text-navy lg:mt-3 lg:leading-[1.04] lg:text-white">
                      <span
                        className={`text-[28px] sm:text-[34px] lg:text-[56px] ${
                          isActive ? "animate-[hero-copy-in_700ms_ease-out] lg:animate-none" : ""
                        }`}
                        style={isActive ? { animationDelay: "90ms" } : undefined}
                      >
                        {slide.titleStrong}
                        {slide.titleLight ? <span className="block font-light">{slide.titleLight}</span> : null}
                      </span>
                    </Heading>
                    <div
                      className={`mt-3 line-clamp-2 max-w-[500px] font-light tracking-[-0.02em] text-muted sm:mt-5 lg:mt-6 lg:line-clamp-3 lg:text-white ${
                        isActive ? "animate-[hero-copy-in_700ms_ease-out] lg:animate-none" : ""
                      } ${
                        slide.categoryName
                          ? "text-[13.5px] leading-6 sm:text-[16px] sm:leading-7 lg:text-[21px]"
                          : "text-[14px] leading-6 sm:text-[17px] sm:leading-7 lg:text-[28px] lg:leading-8"
                      }`}
                      style={isActive ? { animationDelay: "180ms" } : undefined}
                    >
                      {slide.subtitle}
                    </div>
                    <Link
                      href={slide.cta.href}
                      tabIndex={isActive ? 0 : -1}
                      onMouseEnter={pause}
                      onMouseLeave={resume}
                      onFocus={pause}
                      onBlur={resume}
                      className={`mt-4 inline-flex h-[40px] items-center justify-center gap-2 rounded-[6px] bg-[#D97706] px-6 text-[10px] font-semibold uppercase tracking-[0.16em] text-navy transition-colors hover:bg-amber-deep sm:mt-7 sm:h-[44px] sm:px-8 sm:text-[11px] lg:rounded-[5px] ${
                        isActive ? "animate-[hero-copy-in_700ms_ease-out] lg:animate-none" : ""
                      }`}
                      style={isActive ? { animationDelay: "270ms" } : undefined}
                    >
                      {slide.cta.label}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="relative mt-4 hidden overflow-hidden bg-[linear-gradient(180deg,#0B1F3A_0%,#1D4ED8_100%)] text-white lg:mt-0 lg:block lg:h-[514px]">
            <div
              key={`side-copy-${sideKey}`}
              className="relative z-20 px-8 pt-9 animate-[hero-copy-in_700ms_ease-out]"
            >
              <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-white/80">{sideEyebrow}</p>
              <h2 className="mt-5 max-w-[330px] text-[32px] font-semibold leading-[1.02] tracking-[-0.02em]">
                {sideTitle}
                <span className="mt-1 block font-light">{sideTitleAccent}</span>
              </h2>
              <p className="mt-5 line-clamp-2 max-w-[300px] text-[16px] font-light leading-6 text-white/90">{sideSubtitle}</p>
            </div>
            <HeroSideProduct
              products={sideProducts}
              activeProduct={sideProduct}
              fallbackImage={sideImage}
              fallbackAlt={
                activeSlide?.categoryName
                  ? `${activeSlide.categoryName} category`
                  : hero.sideImageAlt || "Solar energy solutions"
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
}
