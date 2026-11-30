import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { ProductQuestion } from "@/models/ProductQuestion";

export async function GET(request: NextRequest) {
  try {
    await connectToDatabase();

    const productId = request.nextUrl.searchParams.get("productId");
    if (!productId || !Types.ObjectId.isValid(productId)) {
      return NextResponse.json({ ok: false, error: "Invalid product ID" }, { status: 400 });
    }

    const page = Math.max(1, parseInt(request.nextUrl.searchParams.get("page") ?? "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(request.nextUrl.searchParams.get("limit") ?? "10", 10)));
    const status = request.nextUrl.searchParams.get("status") ?? "published";

    const query: Record<string, unknown> = { productId: new Types.ObjectId(productId) };
    if (status) query.status = status;

    const [questions, total] = await Promise.all([
      ProductQuestion.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ProductQuestion.countDocuments(query),
    ]);

    return NextResponse.json({ ok: true, questions, total, page, limit });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to fetch questions" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase();

    const productId = request.nextUrl.searchParams.get("productId");
    if (!productId || !Types.ObjectId.isValid(productId)) {
      return NextResponse.json({ ok: false, error: "Invalid product ID" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const { question, customerId } = body as { question: string; customerId?: string };

    if (!question || question.trim().length < 10) {
      return NextResponse.json({ ok: false, error: "Question must be at least 10 characters" }, { status: 400 });
    }

    const settings = await import("@/lib/admin/settings").then((m) => m.getSetting("personalization"));
    const autoPublish = settings?.questions?.autoPublish ?? false;

    const q = await ProductQuestion.create({
      productId: new Types.ObjectId(productId),
      customerId: customerId && Types.ObjectId.isValid(customerId) ? new Types.ObjectId(customerId) : null,
      question: question.trim(),
      status: autoPublish ? "published" : "pending",
      askedAt: new Date(),
    });

    return NextResponse.json(
      { ok: true, question: { id: q._id.toString(), question: q.question, status: q.status, askedAt: q.askedAt } },
      { status: 201 },
    );
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to create question" }, { status: 500 });
  }
}