import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { BuyingGuide } from "@/models/BuyingGuide";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params;
    await connectToDatabase();

    const guide = await BuyingGuide.findOne({ slug, status: "published" }).lean();
    if (!guide) {
      return NextResponse.json({ ok: false, error: "Guide not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, guide });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to fetch guide" }, { status: 500 });
  }
}