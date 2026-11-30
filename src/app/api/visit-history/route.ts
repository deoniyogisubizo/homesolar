import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { VisitHistory } from "@/models/VisitHistory";
import { ensureSessionId } from "@/lib/session";
import { checkRateLimit } from "@/lib/rate-limit";

const MAX_PRODUCTS = 12;
const MAX_SEARCHES = 8;

export async function GET() {
  try {
    const sessionId = await ensureSessionId();
    if (!sessionId) return NextResponse.json({ ok: true, products: [], searches: [] });

    await connectToDatabase();
    const history = await VisitHistory.findOne({ sessionId }).lean();

    return NextResponse.json({
      ok: true,
      products: history?.productIds ?? [],
      searches: history?.searchQueries ?? [],
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to fetch history" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const sessionId = await ensureSessionId();
    if (!sessionId) return NextResponse.json({ ok: false, error: "No session" }, { status: 400 });

    const body = await request.json().catch(() => null);
    const { productId, searchQuery } = body as { productId?: string; searchQuery?: string };

    if (!productId && !searchQuery) {
      return NextResponse.json({ ok: false, error: "Nothing to record" }, { status: 400 });
    }

    const dnt = request.headers.get("dnt") === "1";
    const secGpc = request.headers.get("sec-gpc") === "1";
    if (dnt || secGpc) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    if (!(await checkRateLimit(`visit:${sessionId}`, 60, 60 * 1000))) {
      return NextResponse.json({ ok: false, error: "Rate limit exceeded" }, { status: 429 });
    }

    await connectToDatabase();
    const history = await VisitHistory.findOne({ sessionId });

    if (productId) {
      const productObjId = new Types.ObjectId(productId);
      if (history) {
        const idx = history.productIds.findIndex((id) => id.equals(productObjId));
        if (idx !== -1) history.productIds.splice(idx, 1);
        history.productIds.unshift(productObjId);
        if (history.productIds.length > MAX_PRODUCTS) history.productIds.pop();
        await history.save();
      } else {
        await VisitHistory.create({ sessionId, productIds: [productObjId], searchQueries: [] });
      }
    }

    if (searchQuery) {
      const trimmed = searchQuery.trim();
      if (trimmed) {
        if (history) {
          const idx = history.searchQueries.findIndex((q) => q.toLowerCase() === trimmed.toLowerCase());
          if (idx !== -1) history.searchQueries.splice(idx, 1);
          history.searchQueries.unshift(trimmed);
          if (history.searchQueries.length > MAX_SEARCHES) history.searchQueries.pop();
          await history.save();
        } else {
          await VisitHistory.create({ sessionId, productIds: [], searchQueries: [trimmed] });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to record visit" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const sessionId = await ensureSessionId();
    if (!sessionId) return NextResponse.json({ ok: true });

    await connectToDatabase();
    await VisitHistory.deleteOne({ sessionId });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to clear history" }, { status: 500 });
  }
}