"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Search, UserRound } from "lucide-react";
import { CurrencySelector } from "@/components/currency/CurrencySelector";
import { HeaderCounts } from "@/components/layout/HeaderCounts";
import { MobileMenu } from "@/components/layout/MobileMenu";
import { TopBar } from "@/components/layout/TopBar";
import type { ContactSettings } from "@/lib/admin/settings-defaults";
import type { NavCategory, SiteContentData } from "@/types";

export function Header({
  content,
  brand,
  contact,
  categories,
}: {
  content: SiteContentData;
  brand: { name: string; logo: string };
  contact: ContactSettings;
  categories: NavCategory[];
}) {
  const { header } = content;
  const pathname = usePathname();
  const isProductPage = pathname?.startsWith("/product/") ?? false;
  const isSearchPage = pathname === "/search" || (pathname?.startsWith("/search/") ?? false);
  const hideNav = isProductPage || isSearchPage;
  const [searchOpen, setSearchOpen] = useState(false);
  const searchCollapsed = false;
  const [navVisible, setNavVisible] = useState(true);
  const lastScrollY = useRef(0);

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
    <header className="sticky top-0 z-50 bg-white">
      <TopBar contact={contact} />

      <div className="container-page lg:hidden">
        <div className="flex h-[66px] items-center justify-between gap-3">
          <div className={`flex items-center ${searchCollapsed ? "gap-1.5" : "gap-0"}`}>
            <MobileMenu header={header} categories={categories} />
            {header.searchEnabled ? (
              <Link
                href="/search"
                aria-label="Search products"
                aria-hidden={!searchCollapsed}
                inert={!searchCollapsed}
                className={`flex h-9 shrink-0 touch-manipulation items-center justify-center overflow-hidden rounded-[4px] text-navy transition-all duration-300 ease-out ${
                  searchCollapsed
                    ? "w-9 border border-line opacity-100"
                    : "pointer-events-none w-0 border-0 opacity-0"
                }`}
              >
                <Search className="h-5 w-5 shrink-0" strokeWidth={1.8} />
              </Link>
            ) : null}
          </div>
          <Link href="/" className="flex shrink-0 items-center justify-center" aria-label={brand.name}>
            <Image
              src={header.logo || brand.logo}
              alt={brand.name}
              width={1998}
              height={514}
              priority
              className="h-[36px] w-auto sm:h-[40px]"
            />
          </Link>
          <HeaderCounts labels={{ wishlist: header.wishlistLabel, cart: header.cartLabel }} />
        </div>

        {header.searchEnabled ? (
          <div
            aria-hidden={searchCollapsed}
            inert={searchCollapsed}
            className={`overflow-hidden transition-all duration-300 ease-out ${
              searchCollapsed ? "max-h-0 opacity-0" : "max-h-16 opacity-100"
            }`}
          >
            <form action="/search" className="relative flex items-center pb-3">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted" strokeWidth={1.8} />
            <input
              type="search"
              name="q"
              aria-label={header.searchPlaceholder}
              placeholder={header.searchPlaceholder}
              className="h-10 w-full rounded-[4px] border border-line bg-white pl-9 pr-4 text-[12px] text-ink outline-none transition-colors placeholder:text-muted focus:border-brand"
              />
            </form>
          </div>
        ) : null}
      </div>

      <div className={`container-page hidden lg:grid lg:grid-cols-1 lg:grid-rows-[auto_auto] transition-all duration-300 ease-out`}>
        <div className={`hidden grid-cols-[1fr_auto_1fr] items-center gap-6 transition-all duration-300 ease-out lg:grid ${navVisible ? "h-[96px]" : "h-[70px]"}`}>
        <div className="flex items-center gap-4">
          <CurrencySelector codes={header.currencies} />
          {header.languages.length > 1 ? (
            <>
              <span className="h-4 w-px bg-line" />
              <span className="flex items-center gap-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink">
                {header.language}
                <ChevronDown className="h-4 w-4" />
              </span>
            </>
          ) : null}
          {header.searchEnabled ? (
            <form action="/search" onClick={() => setSearchOpen(true)} className="relative ml-2 hidden items-center md:flex">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted" strokeWidth={1.8} />
              <input
                type="search"
                name="q"
                aria-label={header.searchPlaceholder}
                placeholder={header.searchPlaceholder}
                className="h-10 w-[210px] rounded-[4px] border border-line bg-white pl-9 pr-4 text-[13px] font-semibold text-ink outline-none transition-colors placeholder:font-normal placeholder:text-muted focus:border-brand"
              />
            </form>
          ) : null}
        </div>

        <Link href="/" className={`flex items-center justify-self-center transition-all duration-300 ease-out ${navVisible ? "self-start pt-2" : "self-center"}`} aria-label={brand.name}>
          <Image
            src={header.logo || brand.logo}
            alt={brand.name}
            width={1998}
            height={514}
            priority
            className={`w-auto transition-all duration-300 ease-out ${navVisible ? "h-[46px] xl:h-[52px]" : "h-[40px]"}`}
          />
        </Link>

        <div className="flex items-center justify-end gap-5">
          <Link
            href="/login"
            className="hidden items-center gap-2 text-[14px] font-semibold tracking-[0.06em] text-ink transition-colors hover:text-brand lg:flex"
          >
            <UserRound className="h-[24px] w-[24px]" strokeWidth={1.8} />
            <span className="hidden xl:inline">{header.accountLabel}</span>
          </Link>
          <HeaderCounts labels={{ wishlist: header.wishlistLabel, cart: header.cartLabel }} />
        </div>
        </div>

        {hideNav ? null : (
        <nav
          aria-hidden={!navVisible}
          inert={!navVisible}
          className={`hidden bg-transparent transition-all duration-300 ease-out lg:block ${
            navVisible
              ? "mb-0 translate-y-0 opacity-100"
              : "pointer-events-none -mb-[48px] -translate-y-1 opacity-0"
          }`}
        >
          <div className="flex h-[48px] items-center justify-start gap-6 whitespace-nowrap sm:justify-center xl:gap-8">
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
                      className={`pointer-events-none absolute top-[calc(100%-2px)] z-50 translate-y-2 rounded-[4px] border border-line bg-white opacity-0 shadow-[0_18px_45px_rgba(1,38,78,0.12)] transition-all duration-150 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 ${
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

      {searchOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Search products"
        >
          <form action="/search" method="get" className="w-[min(92vw,560px)] rounded-[6px] border border-line bg-white px-5 py-4 sm:px-6">
            <label className="flex h-12 w-full items-center gap-2 rounded-[5px] bg-tile px-5">
              <Search className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
              <input
                type="search"
                name="q"
                autoFocus
                placeholder="Search solar panels, inverters, batteries..."
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-muted"
              />
            </label>
            <div className="mt-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="inline-flex h-10 items-center justify-center rounded-[5px] px-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink transition-colors hover:bg-tile"
              >
                Close
              </button>
              <button
                type="submit"
                className="inline-flex h-12 items-center justify-center rounded-[5px] bg-gold px-8 text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-gold-dark"
              >
                Search
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </header>
  );
}
