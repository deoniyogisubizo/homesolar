import { NextResponse } from "next/server";
import { cacheLife } from "next/cache";
import { RATE_FEED_CURRENCY, fetchMarketRates, resolveStoreCurrency } from "@/lib/calculator";
import { getSetting } from "@/lib/admin/settings";

async function getMarketRates() {
  "use cache";
  cacheLife("hours");
  return fetchMarketRates();
}

export async function GET() {
  const [{ rates, updatedAt, source }, general] = await Promise.all([
    getMarketRates(),
    getSetting("general"),
  ]);

  return NextResponse.json(
    {
      // Rates are quoted as "units per 1 USD".
      base: RATE_FEED_CURRENCY,
      rates,
      updatedAt,
      source,
      // The currency every persisted amount is denominated in.
      storeCurrency: resolveStoreCurrency(general.currency),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
