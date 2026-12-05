import { headers } from "next/headers";
import { getShowcaseProductPool } from "@/lib/catalog/showcase-products";
import { MarketplaceShowcase } from "@/components/home/marketplace/MarketplaceShowcase";
import { Promos } from "@/components/home/Promos";
import { buildMarketplaceShowcase } from "@/lib/marketplace-showcase";
import type { Category, SiteContentData } from "@/types";

/**
 * The promo slot under the hero alternates between the two promo tiles and the
 * marketplace showcase, so returning shoppers see both over time instead of one
 * block forever.
 *
 * Which one shows is decided in `src/proxy.ts` (it rotates a cookie and passes
 * the choice as a request header) so the render stays pure. First visit shows
 * the marketplace showcase; each later visit flips to the other block.
 */
export async function PromoSlot({
  promos,
  categories,
  storeName,
  whatsappNumber,
}: {
  promos: SiteContentData["promos"];
  categories: Category[];
  storeName: string;
  whatsappNumber: string | null;
}) {
  const slot = (await headers()).get("x-promo-slot");
  const showMarketplace = slot !== "promos";

  // Pulled here, inside the Suspense boundary, so the pool is redrawn on every
  // visit instead of being baked into the prerendered shell.
  const products = await getShowcaseProductPool();

  if (showMarketplace) {
    return (
      <MarketplaceShowcase
        data={buildMarketplaceShowcase({ storeName, whatsappNumber, categories, products })}
      />
    );
  }

  return <Promos promos={promos} />;
}