import { NextResponse } from "next/server";
import { getSetting } from "@/lib/admin/settings";
import { resolveStoreCurrency } from "@/lib/calculator";

/**
 * Exposes the store currency to admin screens that render money on the client.
 * Every amount the app persists is denominated in this currency, so the values
 * are never converted.
 */
export async function GET() {
  const general = await getSetting("general");
  return NextResponse.json({
    currency: resolveStoreCurrency(general.currency),
    currencySymbol: general.currencySymbol || "FRw",
  });
}
