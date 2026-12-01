import Link from "next/link";
import { ProductCardActions } from "@/components/product/ProductCardActions";
import { ProductThumb } from "@/components/product/ProductThumb";
import { PriceTag } from "@/components/currency/Price";
import type { Product } from "@/types";

const badgeLabels = {
  top: "Top",
  sale: "Sale",
} as const;

export function ProductCard({ product }: { product: Product }) {
  const pricing = product.pricing;
  const price = pricing?.effectivePrice ?? product.price;
  const compareAtPrice =
    pricing && pricing.discountPercent > 0 ? pricing.originalPrice : product.compareAtPrice ?? null;
  const discountPercent =
    pricing && pricing.discountPercent > 0
      ? pricing.discountPercent
      : compareAtPrice && compareAtPrice > price
        ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100)
        : 0;
  const priceMax =
    product.priceMax && product.priceMax > product.price
      ? Math.max(price, product.priceMax - ((pricing?.originalPrice ?? product.price) - price))
      : product.priceMax;

  const title = product.cardTitle ?? product.name;
  const description = product.cardSubtitle ?? product.shortDescription ?? product.description ?? "";
  const badge = product.badge ? badgeLabels[product.badge] : null;

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[5px] border border-line bg-white transition-all duration-150 hover:border-brand/40 hover:shadow-[0_10px_26px_rgba(16,24,40,0.10)] focus-within:border-brand/40 focus-within:shadow-[0_10px_26px_rgba(16,24,40,0.10)]">
      <div className="px-4 pt-4">
        <Link href={`/product/${product.slug}`} className="block">
          <h3 className="truncate text-[12px] font-medium uppercase tracking-[0.08em] text-ink transition-colors group-hover:text-brand">
            {title}
          </h3>
        </Link>
        <p className="mt-1 truncate text-[10px] leading-tight text-muted">{description}</p>
      </div>

      <div className="relative mt-3">
        <Link
          href={`/product/${product.slug}`}
          aria-label={title}
          className="relative block h-[160px] w-full overflow-hidden bg-tile"
        >
          <ProductThumb src={product.image} alt={title} />
        </Link>
        {discountPercent > 0 || badge ? (
          <span className="absolute left-3 top-3 rounded-full bg-white px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-gold shadow-[0_3px_12px_rgba(16,24,40,0.12)]">
            {discountPercent > 0 ? `${discountPercent}% off` : badge}
          </span>
        ) : null}
        <div className="absolute right-3 top-3 z-10">
          <ProductCardActions productId={product.id} productName={title} />
        </div>
      </div>

      <div className="mt-auto px-4 pb-4 pt-3">
        <PriceTag price={price} priceMax={priceMax} />
      </div>
    </article>
  );
}