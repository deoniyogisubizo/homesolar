import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { Product } from "@/models/Product";
import { SearchSynonym } from "@/models/SearchSynonym";

/**
 * The words the catalogue actually contains: product-name tokens, tags,
 * category names and configured search synonyms, each with the number of
 * catalogue items carrying it.
 *
 * Used to power "did you mean …?" corrections: a term outside this
 * vocabulary is almost certainly a typo, and the closest term inside it is a
 * product the shop really sells. Cached in-process for a few minutes because
 * the showcase calls it on nearly every keystroke burst.
 */

let cache: { at: number; terms: Map<string, number> } | null = null;
const VOCABULARY_TTL_MS = 10 * 60 * 1000;

const PUBLIC_PRODUCT = { publishStatus: { $nin: ["draft", "archived"] } } as const;

/** Tokens of at least this length; shorter ones match too much noise. */
const MIN_TOKEN_LENGTH = 3;

export async function getSearchVocabulary(): Promise<Map<string, number>> {
  if (cache && Date.now() - cache.at < VOCABULARY_TTL_MS) return cache.terms;

  await connectToDatabase();

  const [names, tagCounts, categoryNames, synonyms] = await Promise.all([
    Product.find(PUBLIC_PRODUCT).select("name").lean(),
    Product.aggregate<{ _id: string; n: number }>([
      { $match: PUBLIC_PRODUCT },
      { $unwind: "$tags" },
      { $group: { _id: "$tags", n: { $sum: 1 } } },
    ]).exec(),
    Category.find({ active: { $ne: false } }).select("name").lean(),
    SearchSynonym.find({ active: true }).select("term synonyms").lean(),
  ]);

  const terms = new Map<string, number>();
  const add = (term: string, weight = 1) => {
    const normalized = term.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (normalized.length < MIN_TOKEN_LENGTH) return;
    terms.set(normalized, (terms.get(normalized) ?? 0) + weight);
  };

  for (const product of names) {
    for (const token of String(product.name ?? "").toLowerCase().match(/[a-z0-9]+/g) ?? []) {
      add(token);
    }
  }
  for (const row of tagCounts) add(String(row._id), row.n);
  for (const category of categoryNames) {
    const name = String(category.name ?? "").toLowerCase();
    add(name.replace(/[^a-z0-9]+/g, ""));
    for (const token of name.match(/[a-z0-9]+/g) ?? []) add(token, 50);
  }
  for (const synonym of synonyms) {
    add(String(synonym.term), 25);
    for (const value of synonym.synonyms ?? []) add(String(value), 25);
  }

  cache = { at: Date.now(), terms };
  return terms;
}

/** Test hook: drop the cached vocabulary. */
export function resetSearchVocabularyCache(): void {
  cache = null;
}