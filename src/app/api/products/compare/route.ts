import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Product } from "@/models/Product";
import { getPricingCampaigns } from "@/lib/data";
import { getEffectivePrice, type PricingContext } from "@/lib/pricing";
import { serializeProduct } from "@/lib/serialize";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const { ids } = body as { ids: string[] };

    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ ok: true, products: [] });
    }
    if (ids.length > 4) {
      return NextResponse.json({ ok: false, error: "Maximum 4 products can be compared" }, { status: 400 });
    }

    const validIds = ids.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) {
      return NextResponse.json({ ok: true, products: [] });
    }

    await connectToDatabase();
    const campaigns = await getPricingCampaigns();
    const context: PricingContext = { campaigns, now: new Date() };

    const products = await Product.find({ _id: { $in: validIds }, publishStatus: "active" })
      .populate("category")
      .lean();

    // Preserve the order from the request
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));
    const ordered = validIds
      .map((id) => productMap.get(id.toString()))
      .filter((p): p is typeof p & NonNullable<typeof p> => Boolean(p));

    const withPricing = ordered.map((product) => {
      const serialized = serializeProduct(product as never);
      if (serialized.price == null) return serialized;
      const quote = getEffectivePrice(
        { id: serialized.id, price: serialized.price, categoryId: serialized.category.id },
        null,
        context,
      );
      return { ...serialized, pricing: quote };
    });

    return NextResponse.json({ ok: true, products: withPricing });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to fetch products" }, { status: 500 });
  }
}