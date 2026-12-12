import { NextResponse, type NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { getExploreFeedPage } from "@/lib/data";
import { ensureSessionId } from "@/lib/session";
import { ExploreFeedState } from "@/models/ExploreFeedState";
import { mergeSeenIds } from "@/lib/explore-feed";

/**
 * Explore Products feed.
 *
 * Every page is a fresh random draw minus the products this visitor has
 * already been shown, so returning visitors keep seeing new items and the
 * whole catalogue gets its turn. What a visitor has been shown is remembered
 * per session (the same cookie the promo-slot rotation uses); browsers that
 * send Do-Not-Track or Global Privacy Control are served the feed without
 * that memory being written.
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const limit = clampNumber(params.get("limit"), 100, 1, 100);
    const page = clampNumber(params.get("page"), 1, 1, 1000);

    const sessionId = await ensureSessionId();
    const seen = await readSeenIds(sessionId);

    const feed = await getExploreFeedPage({ excludeIds: seen });
    // Every fetch is one rotation step: the previously served ids are now
    // recorded as seen, so the next page is a fresh draw for this visitor.
    const products = feed.products;

    await recordSeenIds(request, sessionId, seen, feed.shownIds);

    return NextResponse.json({
      ok: true,
      products,
      page,
      limit,
      remaining: feed.remaining,
      hasMore: feed.remaining > 0,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to load products" }, { status: 500 });
  }
}

async function readSeenIds(sessionId: string): Promise<string[]> {
  try {
    await connectToDatabase();
    const state = await ExploreFeedState.findOne({ sessionId }).select("shownProductIds").lean();
    return (state?.shownProductIds ?? []).map((id) => String(id));
  } catch {
    // Rotation memory is best-effort: a hiccup serves an unrotated page
    // instead of failing the shelf.
    return [];
  }
}

async function recordSeenIds(
  request: NextRequest,
  sessionId: string,
  seen: string[],
  shownIds: string[],
): Promise<void> {
  if (shownIds.length === 0) return;
  const dnt = request.headers.get("dnt") === "1";
  const secGpc = request.headers.get("sec-gpc") === "1";
  if (dnt || secGpc) return;

  try {
    await connectToDatabase();
    const merged = mergeSeenIds(seen, shownIds);
    await ExploreFeedState.updateOne({ sessionId }, { $set: { shownProductIds: merged } }, { upsert: true });
  } catch {
    // The page is already served; losing one rotation step is harmless.
  }
}

function clampNumber(value: string | null, fallback: number, min: number, max: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}