import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Setting } from "@/models/Setting";

/**
 * Tiny uncached endpoint the service worker polls as a kill switch. When
 * `enabled` is false (Setting document "performance" with
 * serviceWorkerEnabled=false) the worker unregisters itself and clears every
 * cache. Default is enabled.
 */
export async function GET() {
  let enabled = true;
  try {
    await connectToDatabase();
    const document = await Setting.findOne({ key: "performance" }).select("value").lean();
    const value = document?.value as { serviceWorkerEnabled?: unknown } | undefined;
    if (value && typeof value.serviceWorkerEnabled === "boolean") {
      enabled = value.serviceWorkerEnabled;
    }
  } catch {
    // Never break the worker's poll: treat as enabled.
  }

  return NextResponse.json(
    { enabled },
    {
      headers: {
        "cache-control": "no-store",
      },
    },
  );
}