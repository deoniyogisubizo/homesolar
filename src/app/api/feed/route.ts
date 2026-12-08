import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Product } from "@/models/Product";
import { SessionEvent } from "@/models/SessionEvent";
import { SessionProfile } from "@/models/SessionProfile";
import { getCustomerSession } from "@/lib/auth/customer";
import { getSetting } from "@/lib/admin/settings";
import { getPricingCampaigns } from "@/lib/data";
import { getEffectivePrice, type PricingContext } from "@/lib/pricing";

async function getSessionProducts(
  sessionId: string,
  limit: number,
): Promise<{ products: Array<{ productId: Types.ObjectId; score: number; product: typeof Product.prototype }>; nextCursor?: string }> {
  await connectToDatabase();

  const settings = await getSetting("personalization");
  const feedConfig = settings.smartFeed;

  // Get session profile
  const profile = await SessionProfile.findOne({ sessionId }).lean();
  const interests = (profile?.interests ?? {}) as Record<string, number>;

  // Get recent events for this session
  const events = await SessionEvent.find({ sessionId })
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();

  // Build candidate pool from recent views, cart adds, purchases
  const candidateScores = new Map<string, number>();

  const EVENT_WEIGHTS_LOCAL: Record<string, number> = { view: 1, search: 2, cart_add: 3, wishlist: 2, purchase: 5, click: 1, cart_remove: 0 };

  for (const event of events) {
    if (!event.productId) continue;
    const pid = event.productId.toString();
    const ageDays = (Date.now() - new Date(event.createdAt).getTime()) / (1000 * 60 * 60 * 24);
    const decay = Math.exp(-ageDays / feedConfig.decayHalfLifeDays);
    const weight = EVENT_WEIGHTS_LOCAL[event.type] ?? 1;
    candidateScores.set(pid, (candidateScores.get(pid) ?? 0) + weight * decay);
  }

  // Add interest-based candidates
  const categoryScores = Object.entries(interests);
  for (const [catId, score] of categoryScores) {
    const catProducts = await Product.find({ category: new Types.ObjectId(catId), publishStatus: "active" })
      .select("_id")
      .limit((feedConfig.candidatePoolMultiplier ?? 3) * limit)
      .lean();
    for (const p of catProducts) {
      const pid = p._id.toString();
      candidateScores.set(pid, (candidateScores.get(pid) ?? 0) + score * (feedConfig.interestWeight ?? 0.6));
    }
  }

  // Add popular/trending as fallback
  const popular = await Product.find({ publishStatus: "active" })
    .sort({ popularityScore: -1 })
    .limit((feedConfig.candidatePoolMultiplier ?? 3) * limit)
    .select("_id popularityScore")
    .lean();
  for (const p of popular) {
    const pid = p._id.toString();
    candidateScores.set(pid, (candidateScores.get(pid) ?? 0) + (p.popularityScore ?? 0) * (feedConfig.popularityWeight ?? 0.3));
  }

  // Score all candidates with pricing context
  const campaigns = await getPricingCampaigns();
  const context: PricingContext = { campaigns, now: new Date() };

  const candidateIds = Array.from(candidateScores.keys()).map((id) => new Types.ObjectId(id));
  const candidates = await Product.find({
    _id: { $in: candidateIds },
    publishStatus: "active",
  })
    .populate("category")
    .lean();

  const productMap = new Map(candidates.map((p) => [p._id.toString(), p]));

  // Apply pricing and calculate final scores with MMR diversity
  const scored: Array<{ productId: Types.ObjectId; score: number; product: typeof candidates[0] }> = [];

  for (const pid of candidateScores.keys()) {
    const product = productMap.get(pid);
    if (!product) continue;
    const baseScore = candidateScores.get(pid) ?? 0;
    const basePrice = product.price;
    const quote =
      basePrice == null
        ? null
        : getEffectivePrice(
            { id: pid, price: basePrice, categoryId: product.category?._id?.toString() ?? null },
            null,
            context,
          );
    const discountBonus = quote && quote.discountPercent > 0 ? quote.discountPercent * 0.1 : 0;
    scored.push({ productId: product._id, score: baseScore + discountBonus, product });
  }

  // MMR diversity selection
  const selected: typeof scored = [];
  const lambda = feedConfig.diversityLambda;
  const remaining = [...scored].sort((a, b) => b.score - a.score);

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      let mmrScore = candidate.score;

      if (selected.length > 0) {
        const similarities = selected.map((s) =>
          jaccardSimilarity(
            new Set(candidate.product.tags.map((t) => t.toLowerCase())),
            new Set(s.product.tags.map((t) => t.toLowerCase())),
          ),
        );
        const maxSim = Math.max(...similarities);
        mmrScore = lambda * candidate.score - (1 - lambda) * maxSim;
      }

      if (mmrScore > bestScore) {
        bestScore = mmrScore;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    selected.push(remaining[bestIdx]);
    remaining.splice(bestIdx, 1);
  }

  // Add exploration items
  const explorationCount = Math.floor(limit * (feedConfig.explorationPercent / 100));
  if (explorationCount > 0 && remaining.length > 0) {
    // Shuffle and take
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    selected.push(...remaining.slice(0, explorationCount));
  }

  return { products: selected.slice(0, limit) };
}

function jaccardSimilarity(setA: Set<string>, setB: Set<string>): number {
  const intersection = new Set([...setA].filter((x) => setB.has(x)));
  const union = new Set([...setA, ...setB]);
  return union.size > 0 ? intersection.size / union.size : 0;
}

export async function GET(request: NextRequest) {
  try {
    const session = await getCustomerSession();
    const sessionId = session?.id ?? null;

    const { searchParams } = new URL(request.url);
    const limit = Math.min(50, Math.max(1, Number.parseInt(searchParams.get("limit") ?? "20", 10)));

    const { products } = await getSessionProducts(sessionId ?? "anon", limit);

    return NextResponse.json({
      ok: true,
      products: products.map((p) => ({
        id: p.productId.toString(),
        score: p.score,
        product: p.product,
      })),
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to fetch feed" }, { status: 500 });
  }
}