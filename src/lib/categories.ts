import type { Category } from "@/types";

export const HOME_CATEGORY_COUNT = 3;

export function shuffleCategories<T>(items: readonly T[]) {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
  }
  return next;
}

export function pickRandomCategories(
  categories: readonly Category[],
  count: number,
  excludeIds: ReadonlySet<string> = new Set(),
): Category[] {
  if (categories.length <= count) return [...categories];

  const fresh = categories.filter((category) => !excludeIds.has(category.id));
  if (fresh.length >= count) {
    return shuffleCategories(fresh).slice(0, count);
  }

  // Too few unseen categories (for example after deletions); fill the row
  // with the remaining categories rather than ever showing duplicates.
  const seen = categories.filter((category) => excludeIds.has(category.id));
  return [...shuffleCategories(fresh), ...shuffleCategories(seen)].slice(0, count);
}
