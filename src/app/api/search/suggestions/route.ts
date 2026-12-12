import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { getPopularSearchQueries } from "@/lib/search";
import { getSearchVocabulary } from "@/lib/search-vocabulary";
import { suggestCorrections } from "@/lib/search-suggestions";

/**
 * Smart-search suggestions.
 *
 * Answers three questions for a query:
 *   1. "did you mean …?" — the closest terms the catalogue actually carries
 *   2. what other shoppers search for (terms that really return products)
 *   3. which categories match the words typed so far
 *
 * The dialog uses this when a query finds nothing, and as a quiet "did you
 * mean" hint when fuzzy search already found something.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim() ?? "";

    await connectToDatabase();
    const [vocabulary, popular, categories] = await Promise.all([
      getSearchVocabulary(),
      getPopularSearchQueries(8),
      query.length >= 2 ? matchingCategories(query) : Promise.resolve([]),
    ]);

    const corrections = query.length >= 2 ? suggestCorrections(query, vocabulary) : null;

    return NextResponse.json(
      {
        ok: true,
        query,
        correctedQuery: corrections?.correctedQuery ?? null,
        corrections: corrections?.corrections ?? [],
        popular,
        categories,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ ok: false, error: "Suggestions failed" }, { status: 500 });
  }
}

/** Categories whose name contains one of the query words. */
async function matchingCategories(query: string): Promise<Array<{ name: string; slug: string }>> {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const words = escaped.split(/\s+/).filter((word) => word.length >= 2);
  if (words.length === 0) return [];

  const categories = await Category.find({
    active: { $ne: false },
    name: { $regex: new RegExp(words.join("|"), "i") },
  })
    .select("name slug")
    .limit(4)
    .lean();

  return categories.map((category) => ({ name: category.name, slug: category.slug }));
}