/**
 * Leaf categories whose products are small components and consumables rather
 * than the main products the shop sells: passives, discretes, ICs, sockets,
 * jumpers and low-value add-ons.
 *
 * They stay fully browsable in search, category pages and Explore Products,
 * but they are kept out of the showcase pools (Featured, Best Selling, hero
 * side products) so those sections carry the main hardware, and they render in
 * the compact card size so a shelf of them does not crowd out real products.
 *
 * Add a slug here to treat another small-part category the same way.
 */
export const SMALL_PART_CATEGORY_SLUGS = [
  "accessories",
  "diodes-rectifiers",
  "igbts",
  "integrated-circuits",
  "logic-ics",
  "memory-ics",
  "mosfets",
  "optoelectronics-sensors",
  "potentiometers",
  "resistors",
  "sensors-modules",
  "switches",
  "transistors",
  "solar-accessories",
] as const;

export function isSmallPartCategorySlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return (SMALL_PART_CATEGORY_SLUGS as readonly string[]).includes(slug);
}