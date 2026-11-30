import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { SessionEvent, type SessionEventType } from "@/models/SessionEvent";
import { SessionProfile } from "@/models/SessionProfile";
import { checkRateLimit } from "@/lib/rate-limit";
import { cookies } from "next/headers";
import { getCustomerSession } from "@/lib/auth/customer";

const EVENT_TYPES: SessionEventType[] = ["view", "search", "cart_add", "cart_remove", "wishlist", "purchase", "click"];

const EVENT_WEIGHTS: Record<SessionEventType, number> = {
  view: 1,
  search: 2,
  cart_add: 3,
  cart_remove: 0,
  wishlist: 2,
  purchase: 5,
  click: 1,
};

interface IncomingEvent {
  type: SessionEventType;
  productId?: string | null;
  query?: string | null;
  metadata?: Record<string, unknown>;
  anonId: string;
  timestamp: number;
}

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase();

    const cookieStore = await cookies();
    const anonIdCookie = cookieStore.get("hs_anon_id")?.value ?? "";

    const session = await getCustomerSession();
    const userId = session?.id ?? null;

    const body = await request.json();
    const { events } = body as { events: IncomingEvent[] };

    if (!Array.isArray(events) || events.length === 0) {
      return NextResponse.json({ ok: false, error: "No events provided" }, { status: 400 });
    }

    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const rateLimitKey = `events:${userId ?? anonIdCookie ?? clientIp}`;
    if (!(await checkRateLimit(rateLimitKey, 100, 60 * 1000))) {
      return NextResponse.json({ ok: false, error: "Rate limit exceeded" }, { status: 429 });
    }

    const validEvents = events
      .filter((event) => EVENT_TYPES.includes(event.type))
      .map((event) => ({
        sessionId: event.anonId || anonIdCookie,
        type: event.type,
        productId: event.productId ? new Types.ObjectId(event.productId) : null,
        query: event.query?.trim() || null,
        metadata: event.metadata ?? {},
        createdAt: new Date(event.timestamp),
      }));

    if (validEvents.length > 0) {
      await SessionEvent.insertMany(validEvents, { ordered: false });
    }

    // Update session profile with weighted interests
    if (userId) {
      await updateSessionProfile(userId, validEvents);
    }

    return NextResponse.json({ ok: true, received: validEvents.length });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to record events" }, { status: 500 });
  }
}

async function updateSessionProfile(sessionId: string, events: Array<{
  type: SessionEventType;
  productId?: Types.ObjectId | null;
}>) {
  if (!sessionId) return;

  const productIds = events
    .filter((e) => e.productId)
    .map((e) => e.productId!.toString());

  if (productIds.length === 0) return;

  // Get category IDs for these products
  const { Product } = await import("@/models/Product");
  const products = await Product.find({ _id: { $in: productIds } }).select("_id category").lean();
  const categoryScores = new Map<string, number>();

  for (const event of events) {
    if (!event.productId) continue;
    const product = products.find((p) => p._id.equals(event.productId!));
    if (!product?.category) continue;
    const catId = product.category.toString();
    const weight = EVENT_WEIGHTS[event.type] ?? 1;
    categoryScores.set(catId, (categoryScores.get(catId) ?? 0) + weight);
  }

  if (categoryScores.size === 0) return;

  await SessionProfile.findOneAndUpdate(
    { sessionId },
    {
      $inc: Object.fromEntries(categoryScores),
      $set: { lastUpdated: new Date() },
    },
    { upsert: true, new: true },
  );
}