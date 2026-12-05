"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Compass, Home, Search, ShoppingCart, UserRound } from "lucide-react";

/**
 * Fixed bottom navigation for the mobile storefront.
 *
 * Five stops, with search as the main element: a raised circular button in the
 * middle so the primary action is the easiest target on a phone. The icons are
 * the same classic outline set the rest of the site uses (1.8 stroke, no fills)
 * so the bar reads as part of the existing chrome instead of a new icon family.
 *
 * Desktop never renders it: the bar and its page spacer are both `lg:hidden`.
 */
export function MobileBottomNav() {
  const pathname = usePathname();
  const [cartCount, setCartCount] = useState(0);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const response = await fetch("/api/cart", { cache: "no-store" });
        if (!active || !response.ok) return;
        const data = (await response.json()) as { count?: number };
        setCartCount(data.count ?? 0);
      } catch {
        // The badge is decorative; the cart page is the source of truth.
      }
    };

    const onCartChanged = () => void load();

    void load();
    window.addEventListener("cart:changed", onCartChanged);
    return () => {
      active = false;
      window.removeEventListener("cart:changed", onCartChanged);
    };
  }, []);

  const isActive = (href: string, exact = false) =>
    exact ? pathname === href : Boolean(pathname?.startsWith(href));

  // Active tabs wear the dimmed amber from the brand palette; the rest stay
  // muted grey so the current stop reads at a glance.
  const tabClass = (active: boolean) =>
    `flex flex-1 flex-col items-center justify-center gap-1 py-2 transition-colors ${
      active ? "text-amber-deep" : "text-muted"
    }`;

  const labelClass = "text-[10px] font-bold uppercase tracking-[0.06em]";

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-50 lg:hidden"
    >
      <div className="relative border-t border-line bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(11,31,58,0.08)]">
        <div className="flex items-stretch">
          <Link
            href="/"
            aria-label="Home"
            aria-current={isActive("/", true) ? "page" : undefined}
            className={tabClass(isActive("/", true))}
          >
            <Home className="h-[22px] w-[22px]" strokeWidth={2} />
            <span className={labelClass}>Home</span>
          </Link>

          <Link
            href="/categories"
            aria-label="Explore categories"
            aria-current={isActive("/categories") || isActive("/category/") ? "page" : undefined}
            className={tabClass(isActive("/categories") || isActive("/category/"))}
          >
            <Compass className="h-[22px] w-[22px]" strokeWidth={2} />
            <span className={labelClass}>Explore</span>
          </Link>

          {/* Search is the main element: larger, raised, and filled with the
              brand navy so it stands out from the four outline tabs. */}
          <Link
            href="/search"
            aria-label="Search products"
            className="flex flex-1 flex-col items-center justify-start"
          >
            <span className="-mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-navy text-white ring-4 ring-white shadow-[0_6px_16px_rgba(11,31,58,0.28)]">
              <Search className="h-6 w-6" strokeWidth={2} />
            </span>
            <span className={`${labelClass} mt-1 text-navy`}>Search</span>
          </Link>

          <Link
            href="/cart"
            aria-label="Cart"
            aria-current={isActive("/cart") ? "page" : undefined}
            className={tabClass(isActive("/cart"))}
          >
            <span className="relative">
              <ShoppingCart className="h-[22px] w-[22px]" strokeWidth={2} />
              {cartCount > 0 ? (
                <span className="absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-[#D97706] bg-[#F59E0B] px-1 text-[10px] font-bold leading-none text-[#0B1F3A]">
                  {cartCount}
                </span>
              ) : null}
            </span>
            <span className={labelClass}>Cart</span>
          </Link>

          <Link
            href="/account"
            aria-label="Account"
            aria-current={isActive("/account") ? "page" : undefined}
            className={tabClass(isActive("/account"))}
          >
            <UserRound className="h-[22px] w-[22px]" strokeWidth={2} />
            <span className={labelClass}>Account</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}