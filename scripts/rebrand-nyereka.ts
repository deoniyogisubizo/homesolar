import dotenv from "dotenv";
import mongoose from "mongoose";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";

dotenv.config({ path: ".env.local" });

/**
 * Full-system rebrand: every trace of "Nyereka Tech" / "Nyereka" becomes
 * "SSH Rwanda Solar System Home", and the import's source provenance comes
 * off the product details entirely.
 *
 * The catalogue was imported from a Nyereka Tech spreadsheet, so the old name
 * survives in four places:
 *   1. product tags                ("nyereka-catalog")
 *   2. product spec rows           ("Source" / "Source page" — dropped from
 *                                  the details table altogether)
 *   3. product photos              (Cloudinary URLs — the assets themselves
 *                                  are moved by scripts/rename-nyereka-photos.ts
 *                                  first; this script repoints the stored URLs)
 *   4. free text                   (descriptions, short descriptions)
 *
 * Run AFTER the photo rename so the rewritten URLs resolve:
 *   npm exec tsx scripts/rename-nyereka-photos.ts
 *   npm exec tsx scripts/rebrand-nyereka.ts --force
 */

const APPLY = process.argv.includes("--force");

/** Brand text that replaces the old name everywhere. */
const BRAND = "SSH Rwanda Solar System Home";

/** Cloudinary URL path the imported photos moved to. */
const OLD_URL_PREFIX = "solarhome/nyereka/solarhome/nyereka/";
const NEW_URL_PREFIX = "solarhome/ssh/catalog/";

const OLD_TAG = "nyereka-catalog";
const NEW_TAG = "ssh-catalog";

/** Spec labels that carried the import provenance; removed from the details. */
const SOURCE_SPEC_LABELS = /^(source|source page|source url)$/i;

/** "Nyereka Tech", "nyerekatech", "Nyereka" — in any casing. */
const NEEDLE = /nyereka\s*tech|nyerekatech|nyereka/gi;

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log("Connected to MongoDB.");

  const products = await Product.find({})
    .select("name tags image gallery images specs description shortDescription detailsIntro")
    .lean();
  console.log(`Products scanned: ${products.length}`);

  let rewritten = 0;
  let urlsChanged = 0;
  let tagsChanged = 0;
  let specsDropped = 0;
  let textChanged = 0;

  const rewriteUrl = (value: unknown): unknown =>
    typeof value === "string" && value.includes(OLD_URL_PREFIX)
      ? value.replace(OLD_URL_PREFIX, NEW_URL_PREFIX)
      : value;

  for (const product of products) {
    const update: Record<string, unknown> = {};

    // Tags: the import marker becomes the brand-neutral one.
    const tags = Array.isArray(product.tags) ? product.tags : [];
    if (tags.includes(OLD_TAG)) {
      update.tags = tags.map((tag) => (tag === OLD_TAG ? NEW_TAG : tag));
      tagsChanged += 1;
    }

    // Photos: swap the folder segment in every stored URL.
    if (typeof product.image === "string" && product.image.includes(OLD_URL_PREFIX)) {
      update.image = rewriteUrl(product.image);
      urlsChanged += 1;
    }
    if (Array.isArray(product.gallery) && product.gallery.some((entry) => String(entry).includes(OLD_URL_PREFIX))) {
      update.gallery = product.gallery.map(rewriteUrl);
    }
    if (
      Array.isArray(product.images) &&
      product.images.some((entry) => String((entry as { src?: string })?.src ?? "").includes(OLD_URL_PREFIX))
    ) {
      update.images = product.images.map((entry) => {
        const image = entry as { src?: string; thumbSrc?: string | null; alt?: string };
        return { ...image, src: String(rewriteUrl(image.src)), thumbSrc: rewriteUrl(image.thumbSrc ?? null) };
      });
    }

    // Specs: drop the source provenance rows outright, then rebrand any text
    // that still carries the old name.
    if (Array.isArray(product.specs)) {
      const specs = product.specs as Array<{ label: string; value: string }>;
      const kept = specs.filter((spec) => !SOURCE_SPEC_LABELS.test(spec.label));
      const nextSpecs = kept.map((spec) => {
        NEEDLE.lastIndex = 0;
        if (!NEEDLE.test(spec.value)) return spec;
        NEEDLE.lastIndex = 0;
        return { ...spec, value: spec.value.replace(NEEDLE, BRAND) };
      });
      if (nextSpecs.length < specs.length) specsDropped += 1;
      if (JSON.stringify(nextSpecs) !== JSON.stringify(specs)) update.specs = nextSpecs;
    }

    // Free text: replace the old name wherever it appears.
    for (const field of ["description", "shortDescription", "detailsIntro"] as const) {
      const value = product[field];
      if (typeof value !== "string") continue;
      NEEDLE.lastIndex = 0;
      if (!NEEDLE.test(value)) continue;
      NEEDLE.lastIndex = 0;
      (update as Record<string, string>)[field] = value.replace(NEEDLE, BRAND);
      textChanged += 1;
    }

    if (Object.keys(update).length === 0) continue;
    rewritten += 1;
    if (APPLY) await Product.updateOne({ _id: product._id }, { $set: update });
  }

  // Categories can carry the source name in their description too.
  const categories = await Category.find({}).select("name description").lean();
  let categoriesChanged = 0;
  for (const category of categories) {
    NEEDLE.lastIndex = 0;
    if (!NEEDLE.test(category.description ?? "")) continue;
    NEEDLE.lastIndex = 0;
    const description = category.description.replace(NEEDLE, BRAND);
    categoriesChanged += 1;
    if (APPLY) await Category.updateOne({ _id: category._id }, { $set: { description } });
  }

  console.log("\nSummary:");
  console.log(`  Products rewritten: ${rewritten}`);
  console.log(`  Photo URLs repointed: ${urlsChanged}`);
  console.log(`  Tags retagged: ${tagsChanged}`);
  console.log(`  Products with source rows removed: ${specsDropped}`);
  console.log(`  Text fields rebranded: ${textChanged}`);
  console.log(`  Categories rebranded: ${categoriesChanged}`);
  console.log(`  Products still mentioning nyereka: ${await Product.countDocuments({ $or: remainingFilters() })}`);

  await mongoose.disconnect();
}

/** Fields the re-scan checks for leftovers. */
function remainingFilters() {
  return [
    { tags: OLD_TAG },
    { image: { $regex: /nyereka/i } },
    { gallery: { $regex: /nyereka/i } },
    { "images.src": { $regex: /nyereka/i } },
    { specs: { $elemMatch: { value: { $regex: /nyereka/i } } } },
    { description: { $regex: /nyereka/i } },
    { shortDescription: { $regex: /nyereka/i } },
  ];
}

main().catch(async (error) => {
  console.error("Rebrand failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});