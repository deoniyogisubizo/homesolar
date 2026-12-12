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
 * The visible list is the Electronics leaves the business actually leads with
 * plus the Solar System tree; Accessories leads the ordering so the biggest,
 * most browsed leaf is the first thing a shopper sees.
 */

/**
 * Electronics leaves the storefront navigation shows: the shop's lead
 * departments — component shelves (resistors, capacitors, diodes, transistors,
 * inductors, ICs), audio, home & kitchen, plus Accessories, which leads.
 */
export const VISIBLE_NAV_CATEGORY_SLUGS = [
  "accessories",
  "audio",
  "integrated-circuits",
  "resistors",
  "transistors",
  "capacitors",
  "diodes-rectifiers",
  "inductors",
  "home-appliances",
] as const;

/**
 * Categories that are always shown: the Solar System super category and its
 * whole tree, so the solar department keeps its full menu.
 */
export const NAV_ALWAYS_VISIBLE_SLUGS = [
  "solar-system",
  "solar-panels",
  "solar-batteries",
  "charge-controllers",
  "solar-inverters",
  "solar-lighting",
  "solar-accessories",
  // The Electronics super category groups the leaves above in the dropdown.
  "electronics",
] as const;

/** Categories shown ahead of everything else in the navigation. */
export const NAV_PRIORITY_SLUGS = ["accessories"] as const;

type NavCategoryLike = { slug: string; order?: number; name?: string };

/** True when the navigation menus show this category. */
export function isNavCategoryVisible(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return (
    (VISIBLE_NAV_CATEGORY_SLUGS as readonly string[]).includes(slug) ||
    (NAV_ALWAYS_VISIBLE_SLUGS as readonly string[]).includes(slug)
  );
}

/** Kept as the inverse of {@link isNavCategoryVisible} for call sites that
 * filter by exclusion. */
export function isNavHiddenCategorySlug(slug: string | null | undefined): boolean {
  return !isNavCategoryVisible(slug);
}

/** Removes the navigation-hidden categories, preserving the incoming order. */
export function filterNavCategories<T extends NavCategoryLike>(categories: T[]): T[] {
  return categories.filter((category) => isNavCategoryVisible(category.slug));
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