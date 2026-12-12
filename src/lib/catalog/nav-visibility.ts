/**
 * Which categories the storefront navigation leads with.
 *
 * The shop sells a very large component catalogue now, so the navigation keeps
 * a short, curated list instead of every leaf. Categories kept out of the
 * menus stay fully reachable — their pages and product links keep working —
 * they simply stop competing for attention in the header dropdown, the mobile
 * category rail, the homepage category shelf, the Explore filters and the
 * search filters.
 *
 * Accessories leads the navigation so the biggest, most browsed leaf is the
 * first thing a shopper sees.
 */

/** Categories hidden from the navigation menus (their pages stay reachable). */
export const HIDDEN_NAV_CATEGORY_SLUGS = [
  "microcontrollers-boards",
  "sensors-modules",
] as const;

/** Categories shown ahead of everything else in the navigation. */
export const NAV_PRIORITY_SLUGS = ["accessories"] as const;

type NavCategoryLike = { slug: string; order?: number; name?: string };

export function isNavHiddenCategorySlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return (HIDDEN_NAV_CATEGORY_SLUGS as readonly string[]).includes(slug);
}

/** Removes the navigation-hidden categories, preserving the incoming order. */
export function filterNavCategories<T extends NavCategoryLike>(categories: T[]): T[] {
  return categories.filter((category) => !isNavHiddenCategorySlug(category.slug));
}

/** Navigation display rank: priority categories first, then menu order, then name. */
export function compareNavCategories(a: NavCategoryLike, b: NavCategoryLike): number {
  const rankA = navPriorityRank(a.slug);
  const rankB = navPriorityRank(b.slug);
  if (rankA !== rankB) return rankA - rankB;
  const orderA = a.order ?? 0;
  const orderB = b.order ?? 0;
  if (orderA !== orderB) return orderA - orderB;
  return (a.name ?? "").localeCompare(b.name ?? "");
}

/** Sorted copy ready for rendering in a navigation surface. */
export function sortNavCategories<T extends NavCategoryLike>(categories: T[]): T[] {
  return [...categories].sort(compareNavCategories);
}

export function navPriorityRank(slug: string | null | undefined): number {
  if (!slug) return Number.MAX_SAFE_INTEGER;
  const index = (NAV_PRIORITY_SLUGS as readonly string[]).indexOf(slug);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}