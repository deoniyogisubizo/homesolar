import Link from "next/link";
import { ProductCardBuyRow, ProductWishlistButton } from "@/components/product/ProductCardActions";
import { ProductThumb } from "@/components/product/ProductThumb";
import { PriceTag } from "@/components/currency/Price";
import { isSmallPartCategorySlug } from "@/lib/catalog/small-parts";
import type { Product } from "@/types";

const badgeLabels = {
  top: "Top",
  sale: "Sale",
} as const;

export function ProductCard({
  product,
  size = "default",
}: {
  product: Product;
  /** "lg" is used by the homepage Explore Products grid, which has room for larger type. */
  size?: "default" | "lg" | "small";
}) {
  const pricing = product.pricing;
  const price = pricing?.effectivePrice ?? product.price;
  const compareAtPrice =
    pricing && pricing.discountPercent > 0 ? pricing.originalPrice : product.compareAtPrice ?? null;
  const discountPercent =
    price != null && pricing && pricing.discountPercent > 0
      ? pricing.discountPercent
      : price != null && compareAtPrice && compareAtPrice > price
        ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100)
        : 0;
  const priceMax =
    product.priceMax && product.price != null && product.priceMax > product.price
      ? Math.max(price ?? product.price, product.priceMax - ((pricing?.originalPrice ?? product.price) - (price ?? product.price)))
      : product.priceMax;

  const title = product.cardTitle ?? product.name;
  const description = product.cardSubtitle ?? product.shortDescription ?? product.description ?? "";
  const badge = product.badge ? badgeLabels[product.badge] : null;
  const categoryName = product.category?.name?.trim() ?? "";
  // A missing category id means the product has no real category document, so
  // there is nothing to link to and the name is shown as plain text.
  const categoryHref = product.category?.id && product.category.slug ? `/category/${product.category.slug}` : null;
  // Small components (resistors, capacitors, fuses, ICs...) get the compact
  // card so a shelf of them carries more products without crowding.
  const small = size === "small" || (size === "default" && isSmallPartCategorySlug(product.category?.slug));
  const large = size === "lg";
  const titleSizeClass = large ? "text-[18px]!" : small ? "text-[13px]!" : "text-[15px]!";
  const descriptionSizeClass = large ? "text-[15px]!" : "text-[13px]!";
  const outOfStock = product.stock <= 0 || product.status === "out_of_stock";

  if (small) {
    return (
      <article className="group relative flex h-full flex-col overflow-hidden rounded-[5px] border border-line bg-white transition-all duration-150 pointer-fine:hover:border-brand/40 pointer-fine:hover:shadow-[0_8px_20px_rgba(29,78,216,0.12)] focus-within:border-brand/40">
        <Link
          href={`/product/${product.slug}`}
          aria-label={title}
          className="relative block h-[112px] w-full overflow-hidden bg-white"
        >
          <ProductThumb src={product.image} alt={title} className="object-contain" />
          {discountPercent > 0 ? (
            <span className="absolute left-2 top-2 rounded-full bg-danger px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.1em] text-white">
              −{discountPercent}%
            </span>
          ) : badge ? (
            <span className="absolute left-2 top-2 rounded-full bg-navy px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.1em] text-white">
              {badge}
            </span>
          ) : null}
        </Link>

        <div className="flex flex-1 flex-col px-2.5 pb-2.5 pt-2">
          {categoryName ? (
            <p className="truncate text-[9px] font-bold uppercase tracking-[0.08em] text-muted">
              {categoryHref ? (
                <Link href={categoryHref} className="transition-colors pointer-fine:hover:text-brand">
                  {categoryName}
                </Link>
              ) : (
                categoryName
              )}
            </p>
          ) : null}

          <Link href={`/product/${product.slug}`} className="mt-1 block">
            <h3 className={`line-clamp-2 min-h-[2.4em] font-semibold! tracking-[0.01em]! text-navy transition-colors pointer-fine:group-hover:text-brand ${titleSizeClass}`}>
              {title}
            </h3>
          </Link>

          <div className="mt-auto flex items-center gap-1.5 pt-2">
            <PriceTag
              price={price}
              priceMax={priceMax}
              className="h-7! rounded-none! sm:h-8!"
            />
            <div className="hidden w-7 shrink-0 sm:block">
              <ProductWishlistButton productId={product.id} productName={title} />
            </div>
          </div>

          <ProductCardBuyRow product={product} outOfStock={outOfStock} compact />
        </div>
      </article>
    );
  }

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[5px] border border-line bg-white transition-all duration-150 pointer-fine:hover:border-brand/40 pointer-fine:hover:shadow-[0_10px_26px_rgba(29,78,216,0.13)] focus-within:border-brand/40 focus-within:shadow-[0_10px_26px_rgba(29,78,216,0.13)]">
      <div className="relative shrink-0">
        <Link
          href={`/product/${product.slug}`}
          aria-label={title}
          className="relative block h-[200px] w-full overflow-hidden bg-white"
        >
          <ProductThumb src={product.image} alt={title} className="object-contain" />
        </Link>
        {discountPercent > 0 || badge ? (
          <span className="absolute left-3 top-3 rounded-full bg-danger px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-white shadow-[0_3px_12px_rgba(220,38,38,0.25)]">
            {discountPercent > 0 ? `${discountPercent}% off` : badge}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <div className="flex items-center gap-2">
          {categoryName ? (
            <p className="min-w-0 flex-1 truncate text-center text-[11px]! font-bold! tracking-[0.04em]! text-muted">
              {categoryHref ? (
                <Link href={categoryHref} className="transition-colors pointer-fine:hover:text-brand">
                  {categoryName}
                </Link>
              ) : (
                categoryName
              )}
            </p>
          ) : (
            <span className="flex-1" />
          )}
        </div>

        <Link href={`/product/${product.slug}`} className="mt-2 block text-center">
          {/* `!` marks: globals.css styles h3/p outside any @layer, so those
              unlayered rules would otherwise win over these utilities. */}
          <h3 className={`truncate ${titleSizeClass} font-semibold! tracking-[0.01em]! text-navy transition-colors pointer-fine:group-hover:text-brand`}>
            <span className="capitalize">{title}</span>
          </h3>
        </Link>
        <p className={`mt-1 line-clamp-2 text-center ${descriptionSizeClass} leading-tight! text-muted`}>{description}</p>

        <div className="mt-auto flex items-center gap-1.5 pt-2 sm:gap-2">
          <div className="min-w-0 flex-1 text-center">
            <PriceTag price={price} priceMax={priceMax} />
          </div>
          <div className="hidden shrink-0 sm:block">
            <ProductWishlistButton productId={product.id} productName={title} />
          </div>
        </div>

        <ProductCardBuyRow product={product} outOfStock={outOfStock} />
      </div>
    </article>
  );
}