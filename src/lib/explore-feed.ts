import { Types } from "mongoose";

/**
 * Rotation rules for the Explore Products feed.
 *
 * The feed remembers the products a visitor has already been shown and leaves
 * them out of the next page. When the unseen catalogue runs low the memory
 * resets, so the shelf stays full and every product keeps coming back around.
 */

/** Products served per Explore Products fetch. */
export const EXPLORE_FEED_PAGE_SIZE = 100;

/** How many shown product ids are remembered per visitor (newest kept). */
export const EXPLORE_FEED_SEEN_CAP = 240;

/**
 * Accessories are the catalogue's biggest leaf, so Explore Products leads
 * with them: they carry the largest single share of every page. Resistors,
 * capacitors and audio carry the next largest shares, the remaining
 * small-part categories a small slice, and the main hardware fills the rest
 * so the grid still shows the whole catalogue.
 */
export const ACCESSORIES_EXPLORE_CAP = 40;
export const RESISTORS_EXPLORE_CAP = 15;
export const CAPACITORS_EXPLORE_CAP = 15;
export const AUDIO_EXPLORE_CAP = 15;

/** Shared cap for the remaining small-part categories (diodes, ICs, …). */
export const SMALL_PART_EXPLORE_CAP = 5;

/** Per-category allowance on an Explore Products page, keyed by slug. */
export const EXPLORE_CATEGORY_CAPS: Record<string, number> = {
  accessories: ACCESSORIES_EXPLORE_CAP,
  resistors: RESISTORS_EXPLORE_CAP,
  capacitors: CAPACITORS_EXPLORE_CAP,
  audio: AUDIO_EXPLORE_CAP,
};

/**
 * Categories kept out of every storefront browse surface (Explore Products,
 * featured picks, hero side products). They stay searchable and their pages
 * stay reachable; they simply stop being surfaced.
 */
export const HIDDEN_BROWSE_CATEGORY_SLUGS = [
  "microcontrollers-boards",
  "sensors-modules",
] as const;

export function isBrowseHiddenCategorySlug(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return (HIDDEN_BROWSE_CATEGORY_SLUGS as readonly string[]).includes(slug);
}

/**
 * Merges the ids a page is about to show into the visitor's memory.
 * Newest entries win, duplicates collapse, and the list is trimmed to the
 * cap so the stored document stays small.
 */
export function mergeSeenIds(
  existing: ReadonlyArray<Types.ObjectId | string>,
  shown: ReadonlyArray<Types.ObjectId | string>,
  cap: number = EXPLORE_FEED_SEEN_CAP,
): Types.ObjectId[] {
  const seen = new Map<string, Types.ObjectId>();
  // Existing first, shown last: re-showing an item moves it to the front so
  // the cap evicts the least recently shown ids, not the newest.
  for (const id of existing) {
    const objectId = toObjectId(id);
    if (objectId) seen.set(objectId.toString(), objectId);
  }
  for (const id of shown) {
    const objectId = toObjectId(id);
    if (objectId) {
      const key = objectId.toString();
      seen.delete(key);
      seen.set(key, objectId);
    }
  }
  const ordered = [...seen.values()];
  return ordered.slice(Math.max(0, ordered.length - cap));
}

/** Only 24-character hex strings become ObjectIds; anything else is dropped. */
export function toObjectId(value: Types.ObjectId | string | undefined | null): Types.ObjectId | null {
  if (!value) return null;
  if (value instanceof Types.ObjectId) return value;
  const text = String(value).trim();
  return /^[a-f\d]{24}$/i.test(text) ? new Types.ObjectId(text) : null;
}

/**
 * Whether a freshly queried page is too thin to serve. A short page means the
 * visitor has already been shown most of the catalogue; below half a page the
 * caller retries without exclusions and starts a fresh rotation cycle, while a
 * page that is at least half full is still served so genuinely new products
 * keep reaching the visitor first.
 */
export function shouldResetRotation(served: number, target: number): boolean {
  return served < Math.ceil(target / 2);
}