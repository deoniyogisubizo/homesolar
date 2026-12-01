import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

/**
 * Re-denominates the shipping settings from the legacy dollar scale to the
 * store currency (RWF).
 *
 * The storefront shipping rates and the free-shipping threshold were authored
 * as dollar amounts (8 / 10 / 50) while every other money value in the store -
 * product prices, delivery fees in COMMERCE_CONFIG, order and invoice totals -
 * is denominated in Rwandan francs. A shopper therefore saw an RWF 8 delivery
 * fee and free shipping from the very first product in the cart.
 *
 * Only values that are still on the dollar scale are rescaled, so running the
 * script twice is safe and already-correct settings are left untouched.
 *
 * Run with: npx tsx scripts/migrate-shipping-to-store-currency.ts [--apply]
 */
const LEGACY_SCALE = 1000;
/** Values at or above this are already on the store-currency scale. */
const STORE_SCALE_FLOOR = 1000;

const apply = process.argv.includes("--apply");

type ShippingZone = { district: string; rate: number; eta?: string };
type ShippingSettings = {
  freeShippingThreshold?: number;
  zones?: ShippingZone[];
  trustBadges?: Array<{ icon?: string; title?: string; subtitle?: string }>;
};

function rescale(value: number) {
  if (!Number.isFinite(value) || value <= 0) return value;
  if (value >= STORE_SCALE_FLOOR) return value;
  return value * LEGACY_SCALE;
}

async function main() {
  const { connectToDatabase } = await import("../src/lib/mongodb");
  const { Setting } = await import("../src/models/Setting");

  await connectToDatabase();

  const document = await Setting.findOne({ key: "shipping" }).lean();
  if (!document) {
    console.log("No shipping settings found. Nothing to migrate.");
    process.exit(0);
  }

  const settings = (document.value ?? {}) as ShippingSettings;
  const changes: string[] = [];

  const threshold = settings.freeShippingThreshold;
  if (typeof threshold === "number") {
    const next = rescale(threshold);
    if (next !== threshold) {
      changes.push(`freeShippingThreshold: ${threshold} -> ${next}`);
      settings.freeShippingThreshold = next;
    }
  }

  for (const zone of settings.zones ?? []) {
    const next = rescale(zone.rate);
    if (next !== zone.rate) {
      changes.push(`zones[${zone.district}].rate: ${zone.rate} -> ${next}`);
      zone.rate = next;
    }
  }

  for (const badge of settings.trustBadges ?? []) {
    if (badge.subtitle && badge.subtitle.includes("$")) {
      const next = badge.subtitle.replace(/\$([\d,.]+)/g, (_match, amount: string) => {
        const value = Number(amount.replace(/,/g, ""));
        if (!Number.isFinite(value)) return `RWF ${amount}`;
        return `RWF ${Math.round(value * LEGACY_SCALE).toLocaleString("en-US")}`;
      });
      if (next !== badge.subtitle) {
        changes.push(`trustBadges[${badge.title}].subtitle: ${badge.subtitle} -> ${next}`);
        badge.subtitle = next;
      }
    }
  }

  if (!changes.length) {
    console.log("Shipping settings are already denominated in the store currency.");
    process.exit(0);
  }

  console.log(`${apply ? "Applying" : "Would apply"} shipping currency migration:`);
  for (const line of changes) console.log(`  - ${line}`);

  if (!apply) {
    console.log("\nDry run. Re-run with --apply to write the changes.");
    process.exit(0);
  }

  await Setting.updateOne({ key: "shipping" }, { $set: { value: settings } });
  console.log("\nShipping settings updated.");
  process.exit(0);
}

main().catch((error) => {
  console.error(
    "Shipping currency migration failed:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
