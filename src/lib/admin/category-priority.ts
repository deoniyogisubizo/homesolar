/**
 * Catalogue ordering used wherever staff browse products: the main elements
 * of a solar system come first (panels, batteries, inverters, chargers,
 * lighting), then the other real categories, and every accessory/chip
 * category (diodes, ICs, resistors, transistors…) last.
 *
 * Anything not listed here keeps its database order and sinks to the end, so
 * new categories never jump ahead of the main ones.
 */
export const MAIN_CATEGORY_SLUGS = [
  // The main elements of a solar system.
  "solar-panels",
  "solar-batteries",
  "solar-inverters",
  "charge-controllers",
  "solar-lighting",
  // The other main categories.
  "sensors-modules",
  "microcontrollers-boards",
  "motors-pumps",
  "displays",
  "audio",
  "tools-equipment",
  "home-appliances",
] as const;

type MainSlug = (typeof MAIN_CATEGORY_SLUGS)[number];

/** 0 = main element, higher = later; unlisted categories come last. */
export function categoryRank(slug: string): number {
  const index = (MAIN_CATEGORY_SLUGS as readonly string[]).indexOf(slug);
  return index === -1 ? MAIN_CATEGORY_SLUGS.length : index;
}

export type PrioritisedCategory = {
  name: string;
  slug: string;
  order?: number;
};

/** Sorts categories main-first, accessories/chips last. */
export function sortCategoriesByPriority<T extends PrioritisedCategory>(categories: T[]): T[] {
  return categories
    .slice()
    .sort(
      (a, b) =>
        categoryRank(a.slug) - categoryRank(b.slug) ||
        (a.order ?? 0) - (b.order ?? 0) ||
        a.name.localeCompare(b.name),
    );
}

/** Sorts any category-carrying row the same way, given its category slug. */
export function compareByCategoryPriority<T extends { categorySlug: string }>(a: T, b: T): number {
  const byRank = categoryRank(a.categorySlug) - categoryRank(b.categorySlug);
  if (byRank !== 0) return byRank;
  return a.categorySlug.localeCompare(b.categorySlug);
}

export function isMainSlug(slug: string): slug is MainSlug {
  return (MAIN_CATEGORY_SLUGS as readonly string[]).includes(slug);
}