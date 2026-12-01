import type { Product } from "@/types";

export type ProductDepartment = "solar" | "electronics";

export const SOLAR_TERMS = [
  { value: "monocrystalline", label: "Monocrystalline" },
  { value: "off-grid", label: "Off-Grid" },
  { value: "mppt", label: "MPPT" },
  { value: "lithium", label: "Lithium" },
  { value: "portable", label: "Portable" },
  { value: "led", label: "LED" },
] as const;

/**
 * Price filter buckets. The thresholds are denominated in the store currency
 * (RWF), the same unit the products are priced in, so the filter can compare
 * them against the raw product price without any conversion.
 *
 * The catalogue mixes two very different segments - electronic components
 * (hundreds of RWF) and solar hardware (hundreds of thousands of RWF) - so the
 * buckets span the whole range instead of assuming a single price scale.
 */
export const PRICE_BUCKETS = [
  { value: "", min: null, max: null },
  { value: "0-5000", min: 0, max: 5000 },
  { value: "5000-50000", min: 5000, max: 50000 },
  { value: "50000-500000", min: 50000, max: 500000 },
  { value: "500000-", min: 500000, max: null },
] as const;

const ELECTRONICS_CATEGORY_SLUGS = new Set(["inverters", "batteries", "lighting"]);

export function getProductDepartment(
  product: Pick<Product, "tags" | "category">,
): ProductDepartment {
  const tags = product.tags.map((tag) => tag.toLowerCase());
  if (tags.includes("electronics")) return "electronics";
  if (tags.includes("solar")) return "solar";
  return ELECTRONICS_CATEGORY_SLUGS.has(product.category.slug) ? "electronics" : "solar";
}

export function matchesSolarTerm(product: Product, term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;

  const haystack = [
    product.name,
    product.description,
    product.shortDescription,
    product.detailsIntro,
    product.category.name,
    ...product.tags,
    ...product.highlights,
    ...product.features.map((feature) => feature.label),
    ...product.specs.flatMap((spec) => [spec.label, spec.value]),
  ]
    .join(" ")
    .toLowerCase();

  return haystack.includes(needle);
}

export function parsePriceRange(value: string): { min: number | null; max: number | null } {
  const [rawMin, rawMax] = value.split("-");
  const min = Number(rawMin);
  const max = Number(rawMax);

  return {
    min: rawMin !== "" && Number.isFinite(min) ? min : null,
    max: rawMax !== "" && rawMax !== undefined && Number.isFinite(max) ? max : null,
  };
}
