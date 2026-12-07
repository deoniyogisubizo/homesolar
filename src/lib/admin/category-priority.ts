/**
 * Catalogue ordering used wherever staff browse products: the main elements
 * of a solar system come first (panels, batteries, inverters, chargers,
 * lighting), then the other real categories, and every accessory/chip
 * category (diodes, ICs, resistors, transistors…) last — with Solar System
 * still ahead of Electronics inside that trailing group.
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

/** The super category that opens every list. */
export const SOLAR_SUPER_SLUG = "solar-system";

/**
 * 0 = main solar element, then the other main categories, and every
 * accessory/chip category last. Pass `superSlug` so the trailing group still
 * runs Solar System → Electronics.
 */
export function categoryRank(slug: string, superSlug?: string | null): number {
  const index = (MAIN_CATEGORY_SLUGS as readonly string[]).indexOf(slug);
  if (index !== -1) return index;
  return MAIN_CATEGORY_SLUGS.length + (superSlug === SOLAR_SUPER_SLUG ? 0 : 1);
}

export type PrioritisedCategory = {
  name: string;
  slug: string;
  order?: number;
  superSlug?: string | null;
};

/** Sorts categories main-first, accessories/chips last. */
export function sortCategoriesByPriority<T extends PrioritisedCategory>(categories: T[]): T[] {
  return categories
    .slice()
    .sort(
      (a, b) =>
        categoryRank(a.slug, a.superSlug) - categoryRank(b.slug, b.superSlug) ||
        (a.order ?? 0) - (b.order ?? 0) ||
        a.name.localeCompare(b.name),
    );
}

/** Price high → low, with names as the final tie-breaker. */
export function compareByCategoryThenPrice<
  T extends { categorySlug: string; superSlug?: string | null; price: number; name: string },
>(a: T, b: T): number {
  const byRank = categoryRank(a.categorySlug, a.superSlug) - categoryRank(b.categorySlug, b.superSlug);
  if (byRank !== 0) return byRank;
  if (b.price !== a.price) return b.price - a.price;
  return a.name.localeCompare(b.name);
}

/**
 * The same ordering as an aggregation expression, so MongoDB can sort (and
 * limit) before the rows leave the database. Point it at the fields that hold
 * the category slug and its super category slug.
 */
export function rankStageExpression(categoryField = "$categorySlug", superField = "$superSlug") {
  return {
    $switch: {
      branches: MAIN_CATEGORY_SLUGS.map((slug, index) => ({
        case: { $eq: [categoryField, slug] },
        then: index,
      })),
      default: {
        $cond: [{ $eq: [superField, SOLAR_SUPER_SLUG] }, MAIN_CATEGORY_SLUGS.length, MAIN_CATEGORY_SLUGS.length + 1],
      },
    },
  };
}