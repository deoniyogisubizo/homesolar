/**
 * Catalogue image helpers.
 *
 * Most imported products have no photo of their own, so every surface that
 * renders a product picture (cards, gallery, cart, checkout, wishlist, order
 * history) has to agree on one "no photo yet" tile. The asset sits next to the
 * brand logo in `public/logo`.
 */

/** Tile rendered wherever a product has no photo yet (WebP: same artwork as the supplied PNG). */
export const PRODUCT_PLACEHOLDER_IMAGE = "/logo/image-coming-soon-placeholder.webp";

/**
 * Paths that earlier imports used for the same tile. Records written by those
 * imports are still mapped onto the current placeholder, so nothing depends on
 * a file that no longer exists.
 */
export const LEGACY_PRODUCT_PLACEHOLDER_IMAGES = [
  "/logo/product-placeholder.webp",
  "/logo/image-coming-soon-placeholder.png",
  "/images/products/component-placeholder.jpg",
] as const;

/** Every path that means "this product has no real photo". */
export const PRODUCT_PLACEHOLDER_PATHS: readonly string[] = [
  PRODUCT_PLACEHOLDER_IMAGE,
  ...LEGACY_PRODUCT_PLACEHOLDER_IMAGES,
];

export function isProductPlaceholder(src: string | null | undefined): boolean {
  if (!src) return true;
  return PRODUCT_PLACEHOLDER_PATHS.includes(src);
}

/**
 * Returns a renderable path for a product photo slot: the photo when there is
 * one, otherwise the "image coming soon" tile.
 */
export function resolveProductImage(src: string | null | undefined): string {
  if (isProductPlaceholder(src)) return PRODUCT_PLACEHOLDER_IMAGE;
  return src as string;
}