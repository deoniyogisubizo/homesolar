import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { ProductQuestion } from "@/models/ProductQuestion";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!Types.ObjectId.isValid(id)) {
      return NextResponse.json({ ok: false, error: "Invalid question ID" }, { status: 400 });
    }

    await connectToDatabase();
    const body = await request.json().catch(() => null);
    const { status, answer } = body as { status?: "pending" | "published" | "rejected"; answer?: string };

    const update: Record<string, unknown> = {};
    if (status) update.status = status;
    if (answer !== undefined) {
      update.answer = answer;
      update.answeredAt = new Date();
      update.answeredBy = "admin";
    }

    const question = await ProductQuestion.findByIdAndUpdate(id, { $set: update }, { new: true }).lean();
    if (!question) {
      return NextResponse.json({ ok: false, error: "Question not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, question });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to update question" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!Types.ObjectId.isValid(id)) {
      return NextResponse.json({ ok: false, error: "Invalid question ID" }, { status: 400 });
    }

    await connectToDatabase();
    await ProductQuestion.findByIdAndDelete(id);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to delete question" }, { status: 500 });
  }
}