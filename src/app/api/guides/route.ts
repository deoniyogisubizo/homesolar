import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { BuyingGuide } from "@/models/BuyingGuide";

export async function GET() {
  try {
    await connectToDatabase();
    const guides = await BuyingGuide.find({ status: "published" })
      .sort({ featuredOrder: 1, createdAt: -1 })
      .select("title slug excerpt coverImage category tags featuredOrder publishedAt")
      .lean();

    return NextResponse.json({ ok: true, guides });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to fetch guides" }, { status: 500 });
  }
}