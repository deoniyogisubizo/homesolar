"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, UserRound } from "lucide-react";
import { CurrencySelector } from "@/components/currency/CurrencySelector";
import { HeaderCounts } from "@/components/layout/HeaderCounts";
import { MobileMenu } from "@/components/layout/MobileMenu";
import { TopBar } from "@/components/layout/TopBar";
import { SmartSearchDialog, SmartSearchTrigger } from "@/components/search/SmartSearchDialog";
import type { ContactSettings } from "@/lib/admin/settings-defaults";
import type { NavCategory, SiteContentData } from "@/types";

export function Header({
  content,
  brand,
  contact,
  categories,
  mobileCategories,
}: {
  content: SiteContentData;
  brand: { name: string; logo: string };
  contact: ContactSettings;
  categories: NavCategory[];
  /** Mobile category rail order (Solar System first); desktop nav keeps `categories`. */
  mobileCategories?: NavCategory[];
}) {
  const { header } = content;
  const pathname = usePathname();
  const router = useRouter();
  const isProductPage = pathname?.startsWith("/product/") ?? false;
  const isSearchPage = pathname === "/search" || (pathname?.startsWith("/search/") ?? false);
  const hideNav = isProductPage || isSearchPage;
  // The mobile category rail marks the category of the page being viewed, and
  // "All" everywhere else.
  const activeCategorySlug = pathname?.startsWith("/category/") ? pathname.split("/")[2] : null;
  const categoryRail = mobileCategories ?? categories;
  // Away from the homepage the mobile/tablet chrome collapses to two rows:
  // the top bar plus one compact row (back, search, filter).
  const isCompactNav = pathname !== "/";
  const [navVisible, setNavVisible] = useState(true);
  const lastScrollY = useRef(0);
  // The header search box opens the centred smart-search dialog instead of
  // submitting a plain query; ⌘K / Ctrl+K opens it from anywhere.
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);

  useEffect(() => {
    if (!header.searchEnabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [header.searchEnabled]);

  useEffect(() => {
    const onScroll = () => {
      const currentScrollY = window.scrollY;
      const diff = currentScrollY - lastScrollY.current;
      if (currentScrollY <= 120) {
        setNavVisible(true);
      } else if (diff > 0) {
        setNavVisible(false);
      } else if (diff < 0) {
        setNavVisible(true);
      }
      lastScrollY.current = currentScrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="sticky top-0 z-50 bg-canvas-warm">
      <TopBar contact={contact} />

      <div className="container-page lg:hidden">
        {isCompactNav ? (
          /* Inner pages: one compact row — back, search, filter. The logo,
             hamburger and category rail belong to the homepage only, and the
             cart lives in the fixed bottom bar. */
          <div className="flex h-[60px] items-center gap-2">
            <button
              type="button"
              onClick={() =>
                window.history.length > 1 ? router.back() : router.push("/")
              }
              aria-label="Go back"
              className="flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-[6px] border border-line text-navy transition-colors hover:border-navy"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
            </button>

            {header.searchEnabled ? (
              <SmartSearchTrigger
                placeholder={header.searchPlaceholder}
                onClick={openSearch}
                variant="compact"
                className="min-w-0 flex-1"
              />
            ) : (
              <div className="flex-1" />
            )}
          </div>
        ) : (
          <>
        <div className="grid h-[86px] grid-cols-[1fr_auto_1fr] items-center gap-3 sm:h-[94px]">
          <div className="flex min-w-0 items-center justify-start">
            <MobileMenu header={header} categories={categories} />
          </div>
          <Link
            href="/"
            className="flex shrink-0 items-center justify-self-center"
            aria-label={brand.name}
          >
            <Image
              src={header.logo || brand.logo}
              alt={brand.name}
              width={2172}
              height={724}
              priority
              className="h-[56px] w-auto sm:h-[64px]"
            />
          </Link>
          <div className="flex min-w-0 items-center justify-end">
            {/* Mobile keeps the cart only; the wishlist stays on desktop. */}
            <HeaderCounts
              labels={{ wishlist: header.wishlistLabel, cart: header.cartLabel }}
              showWishlist={false}
            />
          </div>
        </div>

        {header.searchEnabled ? (
          <div className="pb-3 pt-0.5">
            <SmartSearchTrigger
              placeholder={header.searchPlaceholder}
              onClick={openSearch}
              variant="compact"
            />
          </div>
        ) : null}

        {/* Category rail: "All" plus the catalogue's categories, Solar System
            first, in one endlessly scrollable row. It steps out of the way
            while the visitor scrolls down the page and is back the moment
            they scroll up again (same direction logic as the desktop nav).
            Kept mounted while hidden so the rail's own scroll position
            survives the round trip. */}
        {categoryRail.length ? (
          <nav
            aria-label="Categories"
            className={`-mx-1 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              navVisible ? "" : "hidden"
            }`}
          >
            <div className="flex flex-nowrap gap-2 px-1">
              <Link
                href="/search"
                aria-current={activeCategorySlug ? undefined : "true"}
                className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-[6px] border px-3.5 text-[12px] font-semibold transition-colors ${
                  activeCategorySlug
                    ? "border-line bg-white text-muted hover:border-brand hover:text-brand"
                    : "border-navy bg-navy text-white"
                }`}
              >
                All
              </Link>
              {categoryRail.map((category) => {
                const active = activeCategorySlug === category.slug;
                return (
                  <Link
                    key={category.id}
                    href={`/category/${category.slug}`}
                    aria-current={active ? "true" : undefined}
                    className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-[6px] border px-3.5 text-[12px] font-semibold transition-colors ${
                      active
                        ? "border-navy bg-navy text-white"
                        : "border-line bg-white text-muted hover:border-brand hover:text-brand"
                    }`}
                  >
                    {category.name}
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}

        <div className="h-3" />
          </>
        )}
      </div>

      <div className={`container-page hidden lg:grid lg:grid-cols-1 lg:grid-rows-[auto_auto] transition-all duration-300 ease-out`}>
        <div className={`hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-5 transition-all duration-300 ease-out lg:grid ${navVisible ? "h-[72px] xl:h-[78px]" : "h-[60px]"}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 shrink-0 items-center rounded-[4px] px-1 transition-colors hover:bg-tile">
              <CurrencySelector codes={header.currencies} />
            </div>

            {header.searchEnabled ? (
              <SmartSearchTrigger
                placeholder={header.searchPlaceholder}
                onClick={openSearch}
                className="min-w-0 flex-1"
              />
            ) : null}

            {header.languages.length > 1 ? (
              <span className="flex h-10 shrink-0 items-center gap-1 rounded-[4px] px-2 text-[13px] font-bold uppercase tracking-[0.06em] text-navy">
                {header.language}
                <ChevronDown className="h-4 w-4" />
              </span>
            ) : null}
          </div>

          <Link href="/" className="flex items-center justify-self-center lg:translate-x-20" aria-label={brand.name}>
            <Image
              src={header.logo || brand.logo}
              alt={brand.name}
              width={2172}
              height={724}
              priority
              className={`w-auto transition-all duration-300 ease-out ${navVisible ? "h-[56px] xl:h-[62px]" : "h-[44px]"}`}
            />
          </Link>

          <div className="flex items-center justify-self-end gap-4">
            <Link
              href="/login"
              aria-label={header.accountLabel}
              className="hidden items-center gap-2 text-[14px] font-semibold tracking-[0.06em] text-ink transition-colors hover:text-brand lg:flex"
            >
              <UserRound className="h-[24px] w-[24px]" strokeWidth={1.8} />
              <span className="hidden 2xl:inline">{header.accountLabel}</span>
            </Link>
            <HeaderCounts labels={{ wishlist: header.wishlistLabel, cart: header.cartLabel }} />
          </div>
        </div>

        {hideNav ? null : (
        <nav
          aria-hidden={!navVisible}
          inert={!navVisible}
          className={`mt-2 hidden bg-canvas-warm transition-all duration-300 ease-out lg:block ${
            navVisible
              ? "mb-0 translate-y-0 opacity-100"
              : "pointer-events-none -mb-[40px] -translate-y-1 opacity-0"
          }`}
        >
          <div className="flex h-[40px] items-center justify-start gap-6 whitespace-nowrap sm:justify-center xl:gap-8">
            {header.nav.map((item) => {
              const isCategoryMenu = item.source === "categories";
              const children = isCategoryMenu
                ? categories.map((category) => ({
                    label: category.name,
                    href: `/category/${category.slug}`,
                  }))
                : (item.children ?? []);

              return (
                <div key={item.label} className="group relative flex h-full items-center">
                  <Link
                    href={item.href}
                    className="flex items-center gap-1.5 text-[13px] font-medium tracking-[0.05em] text-muted transition-colors hover:text-navy"
                  >
                    {item.label}
                    {children.length ? <ChevronDown className="h-4 w-4" strokeWidth={1.9} /> : null}
                  </Link>
                  {children.length ? (
                    <div
                      className={`pointer-events-none absolute top-[calc(100%-2px)] z-50 translate-y-2 rounded-[4px] border border-line bg-white opacity-0 shadow-[0_18px_45px_rgba(11,31,58,0.12)] transition-all duration-150 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 ${
                        isCategoryMenu
                          ? "left-0 w-[min(440px,calc(100vw-3rem))] p-3"
                          : "left-1/2 w-[230px] -translate-x-1/2 p-2"
                      }`}
                    >
                      {isCategoryMenu ? (
                        <div className="flex max-h-[min(360px,60vh)] flex-wrap gap-2 overflow-y-auto">
                          {children.map((child) => (
                            <Link
                              key={child.href}
                              href={child.href}
                              className="inline-flex items-center rounded-full border border-line bg-white px-3.5 py-1.5 text-[13px] font-medium tracking-[0.01em] text-muted transition-colors hover:border-brand hover:bg-brand-pale hover:text-navy"
                            >
                              {child.label}
                            </Link>
                          ))}
                        </div>
                      ) : (
                        children.map((child) => (
                          <Link
                            key={child.label}
                            href={child.href}
                            className="block rounded-[3px] px-3 py-2.5 text-[14px] font-medium tracking-[0.02em] text-muted transition-colors hover:bg-brand-pale hover:text-navy"
                          >
                            {child.label}
                          </Link>
                        ))
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </nav>
      )}
      </div>

      <SmartSearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        placeholder={header.searchPlaceholder}
      />
    </header>
  );
}
