import { CategorySidebar } from "@/components/home/marketplace/CategorySidebar";
import { FrequentCard } from "@/components/home/marketplace/FrequentCard";
import { PromoCarousel } from "@/components/home/marketplace/PromoCarousel";
import { ShowcaseIcon } from "@/components/home/marketplace/icons";
import type { MarketplaceShowcaseData } from "@/lib/marketplace-showcase";

/**
 * Marketplace showcase: a category sidebar, three "Frequently searched" product
 * cards and a promo carousel in one row under the hero.
 *
 * Layout: one 5-column row on desktop (sidebar 22%, three equal cards, promo
 * 1.5x). Tablet drops the sidebar into a full-width pill row and lays the cards
 * plus promo out in two columns. Mobile stacks them and turns the cards into a
 * horizontal scroll-snap row.
 */
export function MarketplaceShowcase({ data }: { data: MarketplaceShowcaseData }) {
  return (
    <section aria-label="Marketplace showcase" className="container-page py-5 lg:py-6">
      {data.topBar ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[8px] bg-tile px-4 py-2.5">
          <p className="text-[13px] font-bold tracking-[-0.01em] text-ink">{data.topBar.title}</p>
          {data.topBar.links.length ? (
            <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 md:flex">
              {data.topBar.links.map((link, position) => (
                <span key={link.label} className="flex items-center gap-4">
                  {position > 0 ? <span className="h-3 w-px bg-line" aria-hidden="true" /> : null}
                  <a
                    href={link.href}
                    className="inline-flex items-center gap-2 text-[15px] font-semibold text-ink transition-colors hover:opacity-100"
                  >
                    {/* Solid, small and dimmed: the label leads, the icon only
                        marks the link. */}
                    <ShowcaseIcon
                      name={link.icon}
                      className="h-3.5 w-3.5 text-ink/40"
                      strokeWidth={2.2}
                      solid
                    />
                    {link.label}
                  </a>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-stretch lg:grid-cols-[22%_repeat(3,minmax(0,1fr))_1.5fr] lg:gap-4">
        {/* 1 — category sidebar (a horizontal pill row on small screens). */}
        <CategorySidebar items={data.categories} />

        {/* 2 — the three cards. A scroll-snap row on mobile, real grid columns
            from `md` up, where the wrapper itself stops being a box. */}
        <div className="order-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 md:contents md:overflow-visible md:pb-0">
          {data.frequentlySearched.map((item) => (
            <div key={item.term} className="w-[240px] shrink-0 snap-start md:w-auto md:shrink">
              <FrequentCard item={item} />
            </div>
          ))}
        </div>

        {/* 3 — promo carousel: last column from `md` up. Phones skip it: the promo
            card is lazy-loaded, so the hidden variant costs them no image. */}
        <div className="order-2 hidden md:order-none md:block">
          <PromoCarousel slides={data.promoSlides} quickActions={data.quickActions} />
        </div>
      </div>
    </section>
  );
}