import dotenv from "dotenv";
import mongoose from "mongoose";
import { buildCloudinaryUrl } from "../src/lib/images/cloudinary";

dotenv.config({ path: ".env.local" });

/**
 * Requests every storefront Cloudinary image variant once so the first real
 * visitor never pays the on-the-fly transformation cost. Run after each deploy:
 *   npx tsx scripts/warm-images.ts [--limit 500]
 *
 * Idempotent: Cloudinary caches the derivatives, so re-running only costs the
 * requests.
 */

const APPLY = !process.argv.includes("--dry-run");
const LIMIT_FLAG = process.argv.indexOf("--limit");
const LIMIT = LIMIT_FLAG > -1 ? Number(process.argv[LIMIT_FLAG + 1]) || 500 : 500;

/** Widths used by the real rendered slots (cards, hero, gallery, banner). */
const VARIANTS = [320, 480, 828, 1440];

const TIMEOUT_MS = 20000;

async function warm(url: string): Promise<"hit" | "miss"> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: "GET", signal: controller.signal, cache: "no-store" });
    return response.ok ? "hit" : "miss";
  } catch {
    return "miss";
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });

  const [products, categories] = await Promise.all([
    mongoose.connection.db
      .collection("products")
      .find({ publishStatus: { $ne: "archived" }, image: { $type: "string", $regex: /^https:/ } })
      .project({ image: 1 })
      .toArray(),
    mongoose.connection.db
      .collection("categories")
      .find({ image: { $type: "string", $regex: /^https:/ } })
      .project({ image: 1, bannerImage: 1 })
      .toArray(),
  ]);

  const urls = new Set<string>();
  for (const product of products) urls.add(String(product.image));
  for (const category of categories) {
    if (category.image) urls.add(String(category.image));
    if (category.bannerImage) urls.add(String(category.bannerImage));
  }

  const targets = [...urls]
    .map((url) => ({ url, build: () => buildCloudinaryUrl(url, { width: 0 }) }))
    .slice(0, LIMIT);

  console.log(`Unique images: ${urls.size}; warming ${targets.length} sources × ${VARIANTS.length} variants.`);

  let hits = 0;
  let misses = 0;
  let index = 0;

  if (APPLY) {
    for (const source of [...urls].slice(0, LIMIT)) {
      for (const width of VARIANTS) {
        const variant = buildCloudinaryUrl(source, { width });
        const result = await warm(variant);
        if (result === "hit") hits += 1;
        else misses += 1;
        index += 1;
        if (index % 25 === 0) console.log(`  Warmed ${index}/${targets.length * VARIANTS.length} variants...`);
      }
    }
  }

  console.log(`\nWarm-up summary:`);
  console.log(`  Sources: ${targets.length}`);
  console.log(`  Variants requested: ${index}`);
  console.log(`  Successful (200): ${hits}`);
  console.log(`  Failed: ${misses}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Warm-up failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});