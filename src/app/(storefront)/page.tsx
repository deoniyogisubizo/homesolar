import { Suspense } from "react";
import { BestSelling } from "@/components/home/BestSelling";
import { Categories } from "@/components/home/Categories";
import { Clients } from "@/components/home/Clients";
import { Featured } from "@/components/home/Featured";
import { Hero } from "@/components/home/Hero";
import { InStock } from "@/components/home/InStock";
import { Meet } from "@/components/home/Meet";
import { PromoSlot } from "@/components/home/PromoSlot";
import { SaleStrip } from "@/components/home/SaleStrip";
import { JsonLd } from "@/components/seo/JsonLd";
import { getSetting } from "@/lib/admin/settings";
import {
  getActiveCampaignDisplay,
  getAllCategories,
  getDynamicFeaturedProducts,
  getDynamicHeroProductsByCategory,
  getDynamicSolarSystemBestSellers,
  getSiteContent,
} from "@/lib/data";
import { buildOrganization, buildStore, buildWebSite } from "@/lib/jsonld/organization";
import { getStoreIdentity } from "@/lib/jsonld/store";
import { pageMetadata } from "@/lib/seo/metadata";
import { filterNavCategories } from "@/lib/catalog/nav-visibility";
import type { SiteContentData } from "@/types";

export async function generateMetadata() {
  const [general, seo] = await Promise.all([getSetting("general"), getSetting("seo")]);
  return pageMetadata({
    title: general.tagline ? `${general.storeName} | ${general.tagline}` : general.storeName,
    description: seo.metaDescription,
    path: "/",
    image: seo.ogImage,
    imageAlt: general.storeName,
    noindex: !seo.indexable,
  });
}

export default async function HomePage() {
  const content = await getSiteContent();
  const [allCategories, heroProducts, featured, campaign, store, solarBestSellers] = await Promise.all([
      getAllCategories(),
      getDynamicHeroProductsByCategory(),
      getDynamicFeaturedProducts(),
      getActiveCampaignDisplay(),
      getStoreIdentity(),
      // The Best Selling section is branded for Solar System, so its rotating
      // pool is drawn from the Solar System tree.
      getDynamicSolarSystemBestSellers(),
    ]);
  // The navigation menu decides which leaves a shopper browses; the pages
  // themselves stay reachable (see src/lib/catalog/nav-visibility.ts).
  const visibleCategories = filterNavCategories(allCategories);
  const categories = visibleCategories.filter((category) => category.showOnHome);
  const solarCategories = visibleCategories
    .filter((category) => category.parentSlug === "solar-system")
    .map((category) => ({ id: category.id, slug: category.slug, name: category.name }));
  // The hero banner rotates through shoppable categories only. The super
  // categories (Solar System, Electronics) are groupings the business relies
  // for structure, not shelves a shopper lands on, so they stay out of it.
  const heroCategories = visibleCategories.filter((category) => Boolean(category.parentSlug));

  const promos = campaignPromos(content, campaign);

  const sections = {
    hero: (
      <Hero
        key="hero"
        hero={content.hero}
        categories={heroCategories}
        productsByCategory={heroProducts}
      />
    ),
    sale: <SaleStrip key="sale" sale={content.sale} campaign={campaign} />,
    promos: (
      // The marketplace showcase now fetches its data from an API route
      // so the page can be statically generated while the showcase stays dynamic.
      <Suspense key="promos" fallback={<PromoSlotSkeleton />}>
        <PromoSlot />
      </Suspense>
    ),
    categories: (
      <div key="categories" className="pt-3">
        <Categories categories={categories} />
      </div>
    ),
    bestSelling: (
      <BestSelling
        key="bestSelling"
        content={content.bestSelling}
        products={solarBestSellers}
        solarCategories={solarCategories}
      />
    ),
    featured: <Featured key="featured" content={content.featured} products={featured} />,
    inStock: <InStock key="inStock" title="Explore Products" />,
    meet: <Meet key="meet" meet={content.meet} campaign={campaign} />,
    clients: <Clients key="clients" clients={content.clients} />,
  };

  return (
    <div>
      <JsonLd data={buildOrganization(store)} />
      <JsonLd data={buildWebSite(store)} />
      <JsonLd data={buildStore(store)} />
      {content.sectionOrder.map((section) => sections[section] ?? null)}
    </div>
  );
}

function campaignPromos(content: SiteContentData, campaign: Awaited<ReturnType<typeof getActiveCampaignDisplay>>) {
  if (!campaign?.storefront.bannerEnabled) return content.promos;

  return content.promos.map((promo, index) =>
    index === 0
      ? {
          ...promo,
          eyebrow: campaign.storefront.bannerEyebrow || promo.eyebrow,
          title: campaign.storefront.bannerTitle || promo.title,
          discount: campaign.storefront.bannerSubtitle || promo.discount,
          image: campaign.storefront.bannerImage || promo.image,
          cta: {
            label: campaign.storefront.bannerCtaLabel || promo.cta.label,
            href: campaign.storefront.bannerCtaHref || promo.cta.href,
          },
        }
      : promo,
  );
}

/** Placeholder that keeps the slot's height while the cookie is read. */
function PromoSlotSkeleton() {
  return (
    <div className="container-page py-5 lg:py-6" aria-hidden="true">
      <div className="mb-3 h-[42px] animate-pulse rounded-[8px] bg-tile" />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[22%_repeat(3,minmax(0,1fr))_1.5fr] lg:gap-4">
        <div className="h-[380px] animate-pulse rounded-[12px] bg-tile md:col-span-2 lg:col-span-1" />
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="h-[380px] animate-pulse rounded-[12px] bg-tile" />
        ))}
        <div className="h-[380px] animate-pulse rounded-[12px] bg-tile" />
      </div>
    </div>
  );
}
