import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { connectToDatabase } from "@/lib/mongodb";
import { checkRateLimit } from "@/lib/rate-limit";
import { WebVital, type WebVitalName } from "@/models/WebVital";

const NAMES: WebVitalName[] = ["LCP", "INP", "CLS", "TTFB", "FCP"];
const RATINGS = ["good", "needs-improvement", "poor"] as const;

type Incoming = {
  name?: unknown;
  value?: unknown;
  rating?: unknown;
  route?: unknown;
  navigationType?: unknown;
  deviceClass?: unknown;
  effectiveType?: unknown;
  saveData?: unknown;
  metricId?: unknown;
};

/** Coarse, non-identifying bucket key: a hash of the client IP, never stored. */
function bucketKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() || "local";
  const hash = createHash("sha256").update(ip).digest("hex").slice(0, 16);
  return `vitals:${hash}`;
}

export async function POST(request: NextRequest) {
  // Rate limit: 120 samples per IP per 10 minutes beats any real browser.
  const allowed = await checkRateLimit(bucketKey(request), 120, 10 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json({ ok: false, error: "Too many samples." }, { status: 429 });
  }

  let body: Incoming;
  try {
    body = (await request.json()) as Incoming;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid payload." }, { status: 400 });
  }

  const name = String(body.name ?? "");
  if (!NAMES.includes(name as WebVitalName)) {
    return NextResponse.json({ ok: false, error: "Unknown metric." }, { status: 400 });
  }

  const value = Number(body.value);
  if (!Number.isFinite(value) || value < 0) {
    return NextResponse.json({ ok: false, error: "Invalid value." }, { status: 400 });
  }

  await connectToDatabase();
  await WebVital.create({
    name: name as WebVitalName,
    value,
    rating: RATINGS.includes(body.rating as (typeof RATINGS)[number])
      ? (body.rating as (typeof RATINGS)[number])
      : "good",
    route: String(body.route ?? "/").slice(0, 200),
    navigationType: String(body.navigationType ?? "navigate").slice(0, 40),
    deviceClass: String(body.deviceClass ?? "unknown").slice(0, 20),
    effectiveType: String(body.effectiveType ?? "unknown").slice(0, 20),
    saveData: Boolean(body.saveData),
    metricId: String(body.metricId ?? "").slice(0, 60),
  });

  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}