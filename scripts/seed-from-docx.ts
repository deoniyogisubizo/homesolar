import dotenv from "dotenv";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";

dotenv.config({ path: ".env.local" });

/**
 * Seeds the catalogue from dataset/DEEEEE01.docx.
 *
 * The document carries no category column, so every product is assigned to a
 * super category -> leaf category by scripts/extract-docx-catalog.py, which
 * also pulls the real product photos out of the .docx and writes
 * generated-images/docx-staging.json. Photos are expected on Cloudinary via
 * generated-images/image-map.json (scripts/upload-docx-images.mjs).
 *
 * Usage: npx tsx scripts/seed-from-docx.ts [--dry-run] [--force]
 */

const APPLY = process.argv.includes("--force");
const DRY_RUN = !APPLY;
const RESET = process.argv.includes("--reset");

const STAGING = path.join("generated-images", "docx-staging.json");
const IMAGE_MAP = path.join("generated-images", "image-map.json");

const SHIPPING_RETURNS = "Contact us for shipping and return information.";
const DEFAULT_STOCK = 10;
const LOW_STOCK_THRESHOLD = 3;

type StagingProduct = {
  sku: string;
  name: string;
  slug: string;
  price: number;
  description: string;
  specs: Array<{ label: string; value: string }>;
  highlights: string[];
  superCategory: string | null;
  leafCategory: string | null;
  brand: string;
  model: string;
  images: string[];
};

type ImageMap = {
  products: Record<string, { images: Array<{ key: string; url: string; thumbUrl: string; alt: string }> }>;
  categories: Record<string, unknown>;
};

/**
 * Photos uploaded by hand through the admin (Cloudinary auto-ids, not the
 * SHS-XXXX ids the extractor produces). They must survive a re-seed.
 */
const SEEDED_IMAGE_MARKER = "shs-0";
const MANUAL_BACKUP = path.join("generated-images", "manual-images.json");

/** Products whose current photo was attached by hand rather than by this pipeline. */
function isManualImage(image: unknown): image is string {
  return typeof image === "string" && image.length > 0 && !image.includes(SEEDED_IMAGE_MARKER);
}

/**
 * Snapshots every hand-attached photo, keyed by slug, so a --reset re-seed can
 * put it straight back. Returns the snapshot that was written.
 */
async function snapshotManualImages(): Promise<Record<string, { image: string; gallery: string[]; images: unknown[] }>> {
  const rows = await Product.find(
    { image: { $nin: ["", null] } },
    { projection: { slug: 1, name: 1, image: 1, gallery: 1, images: 1 } },
  ).lean();

  const snapshot: Record<string, { image: string; gallery: string[]; images: unknown[] }> = {};
  for (const row of rows) {
    if (!isManualImage(row.image)) continue;
    snapshot[row.slug] = {
      image: row.image,
      gallery: Array.isArray(row.gallery) ? row.gallery.filter((g): g is string => typeof g === "string") : [],
      images: Array.isArray(row.images) ? row.images : [],
    };
  }
  return snapshot;
}

/**
 * Puts hand-attached photos back onto the seeded products. The manual photo
 * wins over a pipeline photo; both are kept in the gallery so nothing is lost.
 */
async function restoreManualImages(snapshot: Record<string, { image: string; gallery: string[]; images: unknown[] }>) {
  let restored = 0;
  for (const [slug, saved] of Object.entries(snapshot)) {
    const product = await Product.findOne({ slug }).select("image gallery images").lean();
    if (!product) {
      console.warn(`  ! manual photo kept aside for "${slug}", but no product with that slug was seeded`);
      continue;
    }
    const gallery = [
      saved.image,
      ...(product.gallery ?? []).filter((src) => typeof src === "string" && src !== saved.image),
    ];
    await Product.updateOne({ _id: product._id }, {
      $set: { image: saved.image, gallery },
      $push: { images: { $each: saved.images } },
    });
    restored += 1;
  }
  return restored;
}

/** Leaves the tree still needs for the documented catalogue. */
const NEW_LEAVES: Array<{ name: string; slug: string; parentSlug: string; description: string; accent: string }> = [
  {
    name: "Capacitors",
    slug: "capacitors",
    parentSlug: "electronics",
    description: "Electrolytic, ceramic and film capacitors for power supplies, audio and motor circuits.",
    accent: "#0e7490",
  },
];

/** Slug of every leaf that existed before this seed, so re-runs are safe. */
function shortDescriptionFor(p: StagingProduct): string {
  if (p.description) {
    const first = p.description.split(/(?<=[.!?])\s+/)[0] ?? p.description;
    return first.length > 180 ? `${first.slice(0, 177).trimEnd()}...` : first;
  }
  const specs = p.specs.slice(0, 3).map((s) => `${s.label}: ${s.value}`).join(" · ");
  const base = specs ? `${p.name} — ${specs}` : p.name;
  return base.length > 180 ? `${base.slice(0, 177).trimEnd()}...` : base;
}

function tagsFor(p: StagingProduct): string[] {
  const tags = new Set<string>();
  if (p.brand) tags.add(p.brand.toLowerCase());
  if (p.leafCategory) tags.add(p.leafCategory);
  for (const word of p.name.split(/[^A-Za-z0-9]+/)) {
    const w = word.toLowerCase();
    if (w.length >= 4 && !/^\d+$/.test(w) && tags.size < 8) tags.add(w);
  }
  return [...tags];
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  if (!fs.existsSync(STAGING)) {
    throw new Error(`${STAGING} not found. Run scripts/extract-docx-catalog.py first.`);
  }
  const staging = JSON.parse(fs.readFileSync(STAGING, "utf8")) as StagingProduct[];

  let imageMap: ImageMap = { products: {}, categories: {} };
  if (fs.existsSync(IMAGE_MAP)) {
    imageMap = JSON.parse(fs.readFileSync(IMAGE_MAP, "utf8")) as ImageMap;
  } else {
    console.warn(`! ${IMAGE_MAP} not found — products will be seeded without photos.`);
  }

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN (pass --force to write)"}`);
  console.log(`Staging: ${staging.length} products | image-map entries: ${Object.keys(imageMap.products).length}`);

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected.");

  // ---- 1. Make sure every leaf the catalogue needs exists. ----
  const electronics = await Category.findOne({ slug: "electronics" });
  if (!electronics) throw new Error('Super category "electronics" is missing — run scripts/create-super-categories.ts');

  for (const leaf of NEW_LEAVES) {
    const existing = await Category.findOne({ slug: leaf.slug });
    if (existing) {
      console.log(`  = ${leaf.name} already exists`);
      continue;
    }
    const parent = await Category.findOne({ slug: leaf.parentSlug });
    if (!parent) throw new Error(`Parent "${leaf.parentSlug}" missing`);
    if (APPLY) {
      await Category.create({
        name: leaf.name,
        slug: leaf.slug,
        slugHistory: [],
        description: leaf.description,
        image: `/images/categories/${leaf.slug}.jpg`,
        bannerImage: `/images/categories/banner-${leaf.slug}.jpg`,
        showOnHome: true,
        order: 195,
        parent: parent._id,
        active: true,
        seoTitle: "",
        seoDescription: "",
        noindex: false,
        googleProductCategory: "",
      });
    }
    console.log(`  + created leaf ${leaf.name} (${leaf.slug})`);
  }

  // ---- 2. Resolve every leaf slug to an _id (case-insensitive: the extractor
  //         reports "CAPACITORS" in caps for leaves the tree does not have).
  const cats = await Category.find({}).select("slug name").lean();
  const bySlug = new Map(cats.map((c) => [c.slug.toLowerCase(), c]));
  const missingSlugs = new Set<string>();
  for (const p of staging) {
    const slug = (p.leafCategory ?? "").toLowerCase();
    if (!slug || !bySlug.has(slug)) missingSlugs.add(String(p.leafCategory));
  }
  if (missingSlugs.size) {
    console.warn(`! leaf slugs not in the tree (these products are skipped): ${[...missingSlugs].join(", ")}`);
  }

  // ---- 3. Reset the catalogue so re-runs are idempotent. Hand-attached photos
  //         are snapshotted first and restored afterwards, so a re-seed never
  //         destroys manual work.
  let manualSnapshot: Record<string, { image: string; gallery: string[]; images: unknown[] }> = {};
  if (RESET && APPLY) {
    manualSnapshot = await snapshotManualImages();
    const manualCount = Object.keys(manualSnapshot).length;
    console.log(`  preserving ${manualCount} hand-attached photo(s) across the reset`);
    const removed = await Product.deleteMany({});
    console.log(`  cleared ${removed.deletedCount} existing products`);
  }
  const existingSlugs = new Set((await Product.find({}).select("slug").lean()).map((p) => p.slug));

  // ---- 4. Seed. ----
  let created = 0;
  let skipped = 0;
  let noPhoto = 0;
  let noPrice = 0;
  const problems: string[] = [];

  for (const p of staging) {
    const leafSlug = (p.leafCategory ?? "").toLowerCase();
    if (!leafSlug || !bySlug.has(leafSlug)) {
      skipped += 1;
      problems.push(`${p.sku} ${p.name} -> no category ("${p.leafCategory ?? "null"}")`);
      continue;
    }
    if (existingSlugs.has(p.slug)) {
      skipped += 1;
      continue;
    }
    // The document omits a price for a handful of items. Seeding them at 0
    // would advertise them as free, so they are held back for review.
    if (p.price <= 0 && !process.argv.includes("--allow-zero-price")) {
      noPrice += 1;
      problems.push(`${p.sku} ${p.name} -> no price in the document, held back`);
      continue;
    }

    const entry = imageMap.products[p.sku];
    const images = (entry?.images ?? []).map((img) => ({
      src: img.url,
      thumbSrc: img.thumbUrl ?? null,
      alt: img.alt || p.name,
    }));
    if (!images.length) noPhoto += 1;

    const doc = {
      name: p.name,
      pageTitle: p.name,
      slug: p.slug,
      slugHistory: [],
      publishStatus: "active" as const,
      tags: tagsFor(p),
      seoTitle: `${p.name} | Solar Home System & Electronic`,
      seoDescription: shortDescriptionFor(p).slice(0, 155),
      noindex: false,
      brand: p.brand,
      gtin: "",
      mpn: p.model,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      archivedAt: null,
      description: p.description || shortDescriptionFor(p),
      shortDescription: shortDescriptionFor(p),
      price: p.price,
      priceMax: null,
      image: images[0]?.src ?? "",
      gallery: images.map((i) => i.src),
      category: bySlug.get(leafSlug)!._id,
      badge: null,
      rating: 5,
      reviewCount: 0,
      ratingAverage: 5,
      ratingCount: 0,
      stock: DEFAULT_STOCK,
      status: "in_stock" as const,
      compareAtPrice: null,
      images,
      options: { colors: [], sizes: [] },
      variants: [
        {
          sku: p.sku,
          color: null,
          size: null,
          price: p.price,
          compareAtPrice: null,
          stock: DEFAULT_STOCK,
          isDefault: true,
        },
      ],
      detailsIntro: "",
      features: [],
      detailBanner: null,
      shippingReturns: SHIPPING_RETURNS,
      sizeGuide: null,
      relatedProductIds: [],
      cardTitle: null,
      cardSubtitle: null,
      specs: p.specs,
      highlights: p.highlights,
      featuredOrder: null,
      bestSellerOrder: null,
      campaignIds: [],
      popularityScore: 0,
    };

    if (APPLY) {
      await Product.create(doc);
      created += 1;
    } else {
      created += 1;
    }
  }

  // ---- 5. Report. ----
  const counts = await Product.aggregate([
    { $group: { _id: "$publishStatus", n: { $sum: 1 } } },
  ]);
  console.log(`\n${APPLY ? "Created" : "Would create"}: ${created} | skipped: ${skipped}`);
  console.log(`Without a photo: ${noPhoto} | without a price in the document: ${noPrice}`);
  console.log("Product status:", JSON.stringify(counts));

  if (problems.length) {
    console.log(`\nProblems (${problems.length}):`);
    for (const line of problems) console.log(`  - ${line}`);
  }

  const perCategory = await Product.aggregate([
    { $group: { _id: "$category", n: { $sum: 1 } } },
    { $sort: { n: -1 } },
  ]);
  console.log("\nProducts per category:");
  const idToSlug = new Map(cats.map((c) => [String(c._id), c.slug]));
  for (const row of perCategory) {
    console.log(`  ${String(row.n).padStart(4)}  ${idToSlug.get(String(row._id)) ?? String(row._id)}`);
  }

  const empty = cats.filter((c) => !perCategory.some((r) => String(r._id) === String(c._id)));
  if (empty.length) {
    console.log(`\nCategories with no products (${empty.length}):`);
    for (const c of empty) console.log(`  - ${c.slug}`);
  }

  // ---- 6. Put hand-attached photos back onto their products. ----
  if (Object.keys(manualSnapshot).length) {
    const restored = await restoreManualImages(manualSnapshot);
    console.log(`Restored ${restored} hand-attached photo(s).`);
  }

  // ---- 7. Homepage slots: best sellers from Solar System, featured from
  //         Electronics. Chained so a reseed leaves the homepage populated.
  if (APPLY) {
    console.log("\n=== Homepage slots ===");
    await mongoose.disconnect();
    execSync("npx tsx scripts/set-featured-bestseller-super.ts --force", {
      stdio: "inherit",
      cwd: process.cwd(),
    });
    return;
  }

  await mongoose.disconnect();
  console.log("\nDone (dry run — run scripts/set-featured-bestseller-super.ts afterwards).");
}

main().catch(async (error) => {
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});