import { CurrencyProvider } from "@/components/currency/CurrencyProvider";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { FloatingSocialIcons, MobileSocialRow } from "@/components/layout/FloatingSocialIcons";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { ServiceWorkerRegister } from "@/components/layout/ServiceWorkerRegister";
import { WebVitals } from "@/components/layout/WebVitals";
import { getSetting } from "@/lib/admin/settings";
import { resolveStoreCurrency } from "@/lib/calculator";
import { getAllCategories, getNavCategories, getSiteContent } from "@/lib/data";
import { filterNavCategories, navPriorityRank } from "@/lib/catalog/nav-visibility";
import type { NavCategory } from "@/types";

/**
 * Mobile category rail order: Accessories leads the rail, then the Solar
 * System department and its categories, then the rest of the catalogue. The
 * desktop dropdown keeps the catalogue-wide order from `getNavCategories`, so
 * this only affects mobile.
 */
function mobileCategoryRail(categories: Awaited<ReturnType<typeof getAllCategories>>): NavCategory[] {
  const visible = filterNavCategories(categories);
  const lead = visible.filter((category) => navPriorityRank(category.slug) === 0);
  const rest = visible.filter((category) => navPriorityRank(category.slug) !== 0);
  const solar = rest.filter(
    (category) => category.slug === "solar-system" || category.parentSlug === "solar-system",
  );
  const others = rest.filter(
    (category) => !(category.slug === "solar-system" || category.parentSlug === "solar-system"),
  );

  return [...lead, ...solar, ...others].map((category) => ({
    id: category.id,
    name: category.name,
    slug: category.slug,
  }));
}

export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const [content, general, contact, navCategories, allCategories] = await Promise.all([
    getSiteContent(),
    getSetting("general"),
    getSetting("contact"),
    getNavCategories(),
    getAllCategories(),
  ]);

  // Res.cloudinary.com serves every product/category image; warming the
  // connection before the first image request saves DNS + TCP + TLS round
  // trips (seconds on slow networks).

  if (general.maintenanceMode) {
    return (
      <main className="container-page flex min-h-screen items-center justify-center py-20">
        <div className="max-w-[520px] text-center">
          <h1 className="text-[30px] font-semibold tracking-[-0.03em] text-navy">{general.storeName}</h1>
          <p className="mt-4 text-[15px] leading-7 text-muted">{general.maintenanceMessage}</p>
          <p className="mt-6 text-[12px] text-muted">
            {contact.supportEmail} · {contact.primaryPhone}
          </p>
        </div>
      </main>
    );
  }

  return (
    <CurrencyProvider
      storeCurrency={resolveStoreCurrency(general.currency)}
      currencyFormat={general.currencyFormat}
      currencySymbol={general.currencySymbol}
    >
      <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
      <link rel="dns-prefetch" href="https://res.cloudinary.com" />
      <link rel="manifest" href="/manifest.webmanifest" />
      <Header
        content={content}
        brand={{ name: general.storeName, logo: general.logo }}
        contact={contact}
        categories={navCategories}
        mobileCategories={mobileCategoryRail(allCategories)}
      />
      <main className="flex-1">{children}</main>
      <ServiceWorkerRegister />
      <WebVitals />
      <MobileSocialRow socials={content.footer?.socials ?? content.hero?.socials ?? []} />
      <Footer
        content={content}
        contact={contact}
        brand={{ name: general.storeName, logo: general.logoLight || general.logo }}
      />
      <FloatingSocialIcons socials={content.footer?.socials ?? content.hero?.socials ?? []} />

      {/* Fixed mobile bottom bar, plus a spacer so the bar never covers the
          footer's last row when the page is scrolled all the way down. */}
      <div className="h-[calc(76px+env(safe-area-inset-bottom))] lg:hidden" aria-hidden="true" />
      <MobileBottomNav />
    </CurrencyProvider>
  );
}
