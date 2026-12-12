import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";
import { PRODUCT_PLACEHOLDER_IMAGE } from "../src/lib/product-image";

dotenv.config({ path: ".env.local" });

/**
 * Imports the transistor/semiconductor catalogue from "dataset/trans001.docx".
 *
 * The document is a single catalogue table with one row per product: the
 * name/description cell (holding a nested spec table, an optional applications
 * list and a technical note), the category cell, the photo cell and the price
 * cell in RWF.
 *
 * Products are upserted by name, so re-running the script repairs the fields
 * of products that are already in the database instead of duplicating them.
 * Photos are uploaded once to Cloudinary (solarhome/trans-catalog) with
 * deterministic public ids, so later runs reuse the hosted assets.
 *
 * Categories come from the existing Electronics tree; every product maps onto
 * a leaf that already exists (transistors, mosfets, igbts, logic-ics,
 * integrated-circuits).
 *
 * Run with: npm exec tsx scripts/import-trans001.ts [--force]
 * (dry-run by default, like the other import scripts)
 */

const DOCX = "dataset/trans001.docx";
const PLACEHOLDER_IMAGE = PRODUCT_PLACEHOLDER_IMAGE;
const SOURCE_DATE = "12/12/2026";
const APPLY = process.argv.includes("--force");
const REPORT_PATH = APPLY
  ? "/tmp/opencode/trans001-import-report.json"
  : "/tmp/opencode/trans001-import-report-dry-run.json";
const CLOUDINARY_FOLDER = "solarhome/trans-catalog";

type ParsedProduct = {
  name: string;
  description: string[];
  applications: string[];
  specs: Array<{ label: string; value: string }>;
  imageFiles: string[];
  price: number | null;
};

/** Leaf category per product, keyed by the normalized document name. */
const CATEGORY_BY_NAME: Record<string, string> = {
  "2n2222 npn bipolar junction transistor": "transistors",
  "bc547 npn transistor": "transistors",
  "tip120 transistor npn": "transistors",
  "g40t60an3l transistor": "igbts",
  "bc549 to-92 30v low power npn transistor tra21": "transistors",
  "bc558 pnp bipolar junction transistor": "transistors",
  "tip122 - darlington npn transistor": "transistors",
  "tip42 bipolar transistor": "transistors",
  "bc546 npn transistor": "transistors",
  "bc557 pnp transistor": "transistors",
  "tip41c transistor": "transistors",
  "13001s npn transistor": "transistors",
  "bc327 pnp transistor": "transistors",
  "tip31c npn transistor 100v 3a tra21": "transistors",
  "2n6028 transistor": "transistors",
  "2sc2625 c2625 fuji power transistor tra23": "transistors",
  "ss9014 bipolar npn transistor": "transistors",
  "mpsa92 high voltage pnp transistor": "transistors",
  "mpsa42 npn transistor": "transistors",
  "2n3904 - npn transistor": "transistors",
  "s9013 pnp transistor": "transistors",
  "s9012 pnp transistor": "transistors",
  "irf9630 p-channel power transistor": "mosfets",
  "irf9640 p-channel power transistor": "mosfets",
  "rjp30h2a 360v mosfet transistor": "mosfets",
  "mosfet transistor irfp460 500v 20a p-channel": "mosfets",
  "2sc1815 / c1815 – npn small-signal transistor": "transistors",
  "2sd1133 bipolar transistor": "transistors",
  "npn power transistors 2sc5299": "transistors",
  "svf23n50pn n-channel mosfet 500v 23a – to-3p power transistor (23n50)": "mosfets",
  "fqp70n10 n-channel mosfet transistor": "mosfets",
  "igbt fgl40n120 1200v 64a 500w": "igbts",
  "irf4905 p- channel mosfet": "mosfets",
  "sn74ls08 – quadruple two input and gate": "logic-ics",
  "s9018 am/fm amplifier, local oscillator of fm/vhf tuner": "transistors",
  irf5801: "mosfets",
  ca3140e: "integrated-circuits",
  irf1404: "mosfets",
  "bt169 triac": "transistors",
  "sn74ls04 - hex inverting gates": "logic-ics",
  "um66t / bt66 melody ic": "integrated-circuits",
};

/** Fallback keyword rules used when a name is missing from CATEGORY_BY_NAME. */
const CATEGORY_BY_KEYWORD: Array<{ pattern: RegExp; slug: string }> = [
  { pattern: /mosfet|\birf\s?\d|\bsvf\d|\bfqp\d|\brjp\s?\d/i, slug: "mosfets" },
  { pattern: /igbt|\bg\d{2}t\d{2}|\bfgl\d/i, slug: "igbts" },
  { pattern: /logic|gate|sn74/i, slug: "logic-ics" },
  { pattern: /melody|um66|bt66|operational amplifier|op.?amp/i, slug: "integrated-circuits" },
];

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

// Written without literal entities so the source stays ASCII-safe.
const AMP = String.fromCharCode(38);
const unescapeXml = (value: string): string =>
  value
    .split(`${AMP}lt;`).join("<")
    .split(`${AMP}gt;`).join(">")
    .split(`${AMP}quot;`).join(String.fromCharCode(34))
    .split(`${AMP}apos;`).join("'")
    .split(`${AMP}amp;`).join(AMP);

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

const formatNumber = (value: number): string => new Intl.NumberFormat("en-US").format(value);

const parsePrice = (value: unknown): number | null => {
  const text = String(value ?? "");
  const match = text.match(/(\d[\d,]*)/);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
};

const normalizeName = (value: string): string => clean(value).toLowerCase();

/**
 * Returns the outermost blocks for the given tags in document order. A stack
 * scanner keeps nested blocks of the same tag (a paragraph inside a table
 * cell, a spec table inside the catalogue table) out of the result, and emits
 * self-closing elements (<w:p/>) as their own block.
 */
function topLevelBlocks(xml: string, tags: string[]): Array<{ tag: string; xml: string }> {
  const pattern = new RegExp(`<(/?)((?:${tags.join("|")}))((?:\\s[^>]*?)?)(/?)>`, "g");
  const blocks: Array<{ tag: string; xml: string }> = [];
  const stack: string[] = [];
  let rootTag: string | null = null;
  let start = -1;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    const [full, closing, tag, , selfClose] = match;
    if (selfClose) {
      if (stack.length === 0) blocks.push({ tag, xml: full });
      continue;
    }
    if (!closing) {
      if (stack.length === 0) {
        start = match.index;
        rootTag = tag;
      }
      stack.push(tag);
    } else {
      if (stack.length === 0) continue;
      stack.pop();
      if (stack.length === 0 && rootTag === tag && start >= 0) {
        blocks.push({ tag, xml: xml.slice(start, match.index + full.length) });
        start = -1;
        rootTag = null;
      }
    }
  }
  return blocks;
}

function extractText(xml: string): string {
  return unescapeXml([...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join(""));
}

function detectImageMime(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP")
    return "image/webp";
  throw new Error("Unsupported image type in docx media.");
}

function paragraphTexts(xml: string): string[] {
  return topLevelBlocks(xml, ["w:p"])
    .map((block) => clean(extractText(block.xml)))
    .filter((text) => text.length > 0);
}

function removeBlocks(xml: string, blocks: Array<{ tag: string; xml: string }>): string {
  let out = xml;
  for (const block of blocks) out = out.replace(block.xml, "");
  return out;
}

/**
 * Walks the catalogue table: one product per row, with the name/description
 * cell (holding the nested spec table), the category cell, the photo cell and
 * the price cell. Trailing blank rows and the header row are skipped.
 */
function parseDocx(): { products: ParsedProduct[]; mediaDir: string } {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "trans-catalog-"));
  const mediaDir = path.join(workDir, "word", "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  execFileSync("unzip", ["-o", "-q", DOCX, "-d", workDir]);

  const doc = fs.readFileSync(path.join(workDir, "word", "document.xml"), "utf8");
  const rels = fs.readFileSync(path.join(workDir, "word", "_rels", "document.xml.rels"), "utf8");

  const relMap = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(match[1], match[2]);
  }

  const body = doc.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? doc;
  const outerTable = topLevelBlocks(body, ["w:tbl"])[0];
  if (!outerTable) throw new Error("No catalogue table found in the document.");
  const rows = topLevelBlocks(outerTable.xml, ["w:tr"]);
  console.log(`Catalogue rows found: ${rows.length}`);

  const products: ParsedProduct[] = [];

  for (const row of rows) {
    const cells = topLevelBlocks(row.xml, ["w:tc"]);
    if (cells.length < 4) continue;

    // The spec table lives inside the name cell; take it out first so the
    // remaining paragraphs are the name, description, applications and notes.
    const specTables = topLevelBlocks(cells[0].xml, ["w:tbl"]);
    const lines = paragraphTexts(removeBlocks(cells[0].xml, specTables));
    if (lines.length === 0) continue;

    const name = lines[0];
    const priceCell = clean(extractText(cells[3].xml));
    if (/^name\s+description/i.test(name) || /^price$/i.test(priceCell)) continue; // header row

    const description: string[] = [];
    const applications: string[] = [];
    let collectingApplications = false;

    for (const line of lines.slice(1)) {
      if (/^(technical specifications|essential technical specifications)$/i.test(line)) {
        collectingApplications = false;
        continue;
      }
      if (/^applications?$/i.test(line)) {
        collectingApplications = true;
        continue;
      }
      const inlineApplications = line.match(/^applications\s*:\s*(.+)$/i);
      if (inlineApplications) {
        for (const item of inlineApplications[1].split(/[,;]/)) {
          const value = clean(item).replace(/^(and|or)\s+/i, "");
          if (value && !applications.includes(value)) applications.push(value);
        }
        collectingApplications = false;
        continue;
      }
      if (
        collectingApplications &&
        !/^(technical note|note|typical pin|pin identification|datasheet|manufacturer|description|complementary)\b/i.test(
          line,
        )
      ) {
        applications.push(line);
        continue;
      }
      collectingApplications = false;
      const descriptionMatch = line.match(/^(?:product description|description)\s*:\s*(.*)$/i);
      description.push(descriptionMatch ? descriptionMatch[1] : line);
    }

    const specs: Array<{ label: string; value: string }> = [];
    for (const table of specTables) {
      for (const specRow of topLevelBlocks(table.xml, ["w:tr"])) {
        const specCells = topLevelBlocks(specRow.xml, ["w:tc"]);
        if (specCells.length < 2) continue;
        const label = clean(extractText(specCells[0].xml));
        const value = clean(extractText(specCells[1].xml));
        if (!label || !value) continue;
        if (/^(parameter|specification)$/i.test(label)) continue;
        specs.push({ label, value });
      }
    }

    const imageFiles = [...cells[2].xml.matchAll(/<a:blip[^>]*r:embed="([^"]+)"/g)]
      .map((match) => relMap.get(match[1]))
      .filter((target): target is string => Boolean(target))
      .map((target) => path.basename(target));

    const price = parsePrice(priceCell);

    products.push({ name, description, applications, specs, imageFiles, price });
  }

  // The document lists the G40T60AN3L IGBT twice; keep the first occurrence.
  const seen = new Set<string>();
  return {
    products: products.filter((product) => {
      const key = normalizeName(product.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
    mediaDir,
  };
}

async function uploadImage(mediaDir: string, mediaFile: string): Promise<{ url: string; thumbUrl: string }> {
  const buffer = fs.readFileSync(path.join(mediaDir, mediaFile));
  const mimeType = detectImageMime(buffer);
  const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
  const publicId = `${CLOUDINARY_FOLDER}/trans-${path.parse(mediaFile).name}`;

  const result = await cloudinary.uploader.upload(dataUri, {
    folder: CLOUDINARY_FOLDER,
    public_id: `trans-${path.parse(mediaFile).name}`,
    resource_type: "image",
    format: "webp",
    quality: "auto:good",
    transformation: [{ width: 1800, height: 1800, crop: "limit" }],
    overwrite: true,
    invalidate: true,
  });

  const thumbUrl = cloudinary.url(publicId, {
    width: 480,
    height: 480,
    crop: "fill",
    format: "webp",
    quality: "auto:good",
  });

  return { url: result.secure_url, thumbUrl };
}

/**
 * Reuses photos already hosted under solarhome/trans-catalog (the public ids
 * are deterministic per media file) and uploads only what is missing.
 */
async function resolveImages(
  mediaDir: string,
  mediaFiles: string[],
): Promise<{ urls: Map<string, { url: string; thumbUrl: string }>; uploaded: string[] }> {
  const urls = new Map<string, { url: string; thumbUrl: string }>();
  const existing = new Set<string>();
  try {
    const result = await cloudinary.api.resources({
      type: "upload",
      prefix: `${CLOUDINARY_FOLDER}/`,
      max_results: 100,
    });
    for (const resource of result.resources ?? []) existing.add(resource.public_id as string);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`  ! Could not list Cloudinary resources (${message}); every photo will be re-uploaded.`);
  }

  const uploaded: string[] = [];
  for (const mediaFile of mediaFiles) {
    const publicId = `${CLOUDINARY_FOLDER}/trans-${path.parse(mediaFile).name}`;
    if (existing.has(publicId)) {
      urls.set(mediaFile, {
        url: cloudinary.url(publicId, { secure: true }).toString(),
        thumbUrl: cloudinary
          .url(publicId, { width: 480, height: 480, crop: "fill", format: "webp", quality: "auto:good" })
          .toString(),
      });
      continue;
    }
    if (APPLY) {
      const result = await uploadImage(mediaDir, mediaFile);
      urls.set(mediaFile, result);
      uploaded.push(mediaFile);
    } else {
      urls.set(mediaFile, { url: `(dry-run) would upload ${mediaFile} -> ${publicId}`, thumbUrl: "" });
    }
  }
  return { urls, uploaded };
}

function categorySlugFor(name: string): { slug: string; mapped: boolean } {
  const direct = CATEGORY_BY_NAME[normalizeName(name)];
  if (direct) return { slug: direct, mapped: true };
  for (const rule of CATEGORY_BY_KEYWORD) {
    if (rule.pattern.test(name)) return { slug: rule.slug, mapped: false };
  }
  return { slug: "transistors", mapped: false };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const cloudKey = process.env.CLOUDINARY_API_KEY;
  const cloudSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !cloudKey || !cloudSecret) {
    throw new Error("Cloudinary credentials are missing from .env.local.");
  }
  cloudinary.config({ cloud_name: cloudName, api_key: cloudKey, api_secret: cloudSecret, secure: true });

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  console.log(`Reading ${DOCX}...`);
  const { products, mediaDir } = parseDocx();
  console.log(`  Products parsed: ${products.length}`);

  for (const product of products) {
    if (!categorySlugFor(product.name).mapped) {
      console.warn(`  ! No explicit category mapping for "${product.name}"; keyword fallback used.`);
    }
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected to MongoDB.");

  const categories = await Category.find({}).select("name slug parent order").lean();
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));

  const neededImages = [...new Set(products.flatMap((product) => product.imageFiles))];
  console.log(`\nResolving ${neededImages.length} embedded photos on Cloudinary (${CLOUDINARY_FOLDER})...`);
  const { urls: imageUrls, uploaded } = await resolveImages(mediaDir, neededImages);
  console.log(
    `  ${uploaded.length ? `Uploaded ${uploaded.length} photos` : "No new uploads"} (${APPLY ? "apply" : "dry-run"}).`,
  );

  const existingProducts = await Product.find({}).select("name mpn slug image category price").lean();
  const existingByName = new Map(existingProducts.map((product) => [normalizeName(product.name), product]));

  const maxSku = (
    await Product.find({ mpn: /^SHS-\d+$/ }).select("mpn").sort({ mpn: -1 }).limit(1).lean()
  )[0]?.mpn;
  let nextSkuNumber = maxSku ? Number(String(maxSku).replace("SHS-", "")) + 1 : 1;
  console.log(`Next SKU: SHS-${String(nextSkuNumber).padStart(4, "0")}`);

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    source: DOCX,
    created: [] as Array<{ sku: string; name: string; category: string; price: number | null; action: string }>,
    updated: [] as Array<{ sku: string; name: string; category: string; price: number | null }>,
    skipped: [] as Array<{ name: string; reason: string }>,
    errors: [] as string[],
    summary: { created: 0, updated: 0, skipped: 0, errors: 0 },
  };

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const product of products) {
    const categoryInfo = categorySlugFor(product.name);
    const category = categoryBySlug.get(categoryInfo.slug);
    if (!category) {
      skipped += 1;
      report.skipped.push({ name: product.name, reason: `Category "${categoryInfo.slug}" not found.` });
      continue;
    }

    const price = product.price;
    const mediaFiles = product.imageFiles;
    const images = mediaFiles
      .map((mediaFile) => imageUrls.get(mediaFile))
      .filter((entry): entry is { url: string; thumbUrl: string } => Boolean(entry));
    const image = images[0]?.url ?? PLACEHOLDER_IMAGE;

    const applicationsLine = product.applications.length
      ? `Applications: ${product.applications.join(" · ")}`
      : "Applications: general electronic circuits.";

    const descriptionParts = [
      ...product.description,
      applicationsLine,
      `Category: ${category.name}.`,
      price !== null
        ? `Retail price: RWF ${formatNumber(price)}.`
        : "Retail price is not listed in the source catalogue — confirm with the shop.",
      `Source: transistor catalogue import, ${SOURCE_DATE}.`,
    ];
    const description = descriptionParts.join("\n\n");

    const specs = [
      ...product.specs,
      { label: "Retail price (RWF)", value: price !== null ? formatNumber(price) : "Not listed" },
      { label: "Category", value: category.name },
      { label: "Source", value: `Transistor catalogue import, ${SOURCE_DATE}` },
    ];

    const existing = existingByName.get(normalizeName(product.name));
    const gallery = images.length > 0 ? images.map((entry) => entry.url) : [PLACEHOLDER_IMAGE];
    const imagesDoc =
      images.length > 0
        ? images.map((entry) => ({ src: entry.url, thumbSrc: entry.thumbUrl || null, alt: product.name }))
        : [{ src: PLACEHOLDER_IMAGE, thumbSrc: null, alt: product.name }];

    const shared = {
      description,
      shortDescription: `${product.name} — ${category.name}.`.slice(0, 400),
      detailsIntro: description,
      price,
      priceMax: null,
      image,
      gallery,
      images: imagesDoc,
      category: category._id,
      specs,
      highlights: product.applications,
      tags: ["trans-catalog", category.slug],
    };

    if (existing) {
      if (APPLY) {
        try {
          await Product.updateOne({ _id: existing._id }, { $set: { ...shared, publishStatus: "active" } });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          report.errors.push(`${existing.mpn} ${product.name}: ${message}`);
          console.error(`  ERROR ${existing.mpn} ${product.name}: ${message}`);
          continue;
        }
      }
      updated += 1;
      report.updated.push({
        sku: existing.mpn,
        name: product.name,
        category: category.name,
        price,
      });
      console.log(
        `  UPDATE ${existing.mpn} ${product.name} [${category.name}] ${
          price !== null ? `RWF ${formatNumber(price)}` : "price on request"
        }`,
      );
      continue;
    }

    const sku = `SHS-${String(nextSkuNumber).padStart(4, "0")}`;
    nextSkuNumber += 1;

    const doc = {
      name: product.name,
      pageTitle: product.name,
      slug: `${slugify(product.name)}-${sku.toLowerCase()}`,
      slugHistory: [],
      publishStatus: "active" as const,
      tags: ["trans-catalog", category.slug],
      seoTitle: "",
      seoDescription: "",
      noindex: false,
      brand: "",
      gtin: "",
      mpn: sku,
      lowStockThreshold: 5,
      archivedAt: null,
      description,
      shortDescription: shared.shortDescription,
      price,
      priceMax: null,
      image,
      gallery,
      category: category._id,
      badge: null,
      rating: 0,
      reviewCount: 0,
      ratingAverage: 0,
      ratingCount: 0,
      // The catalogue does not state stock levels; items are published and
      // sellable, with zero on-hand tracked until stock is entered.
      stock: 0,
      status: "out_of_stock" as const,
      compareAtPrice: null,
      images: imagesDoc,
      options: { colors: [], sizes: [] },
      variants: [],
      detailsIntro: description,
      features: [],
      detailBanner: null,
      shippingReturns: "Contact us for shipping and return information.",
      sizeGuide: null,
      relatedProductIds: [],
      cardTitle: null,
      cardSubtitle: null,
      specs,
      highlights: product.applications,
      featuredOrder: null,
      bestSellerOrder: null,
      campaignIds: [],
      popularityScore: 0,
    };

    if (APPLY) {
      try {
        await Product.create(doc);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        report.errors.push(`${sku} ${product.name}: ${message}`);
        console.error(`  ERROR ${sku} ${product.name}: ${message}`);
        continue;
      }
    }

    existingByName.set(normalizeName(product.name), { _id: null, mpn: sku } as (typeof existingProducts)[number]);
    created += 1;
    report.created.push({ sku, name: product.name, category: category.name, price, action: "created" });
    console.log(
      `  CREATE ${sku} ${product.name} [${category.name}] ${
        price !== null ? `RWF ${formatNumber(price)}` : "price on request (not listed)"
      }${mediaFiles.length ? "" : " (no photo)"}`,
    );
  }

  if (APPLY) {
    console.log("\nDatabase verification:");
    for (const slug of [...new Set(products.map((product) => categorySlugFor(product.name).slug))]) {
      const count = await Product.countDocuments({ tags: slug });
      console.log(`  Products tagged "${slug}": ${count}`);
    }
    const withPrice = await Product.countDocuments({ tags: "trans-catalog", price: { $gt: 0 } });
    console.log(`  trans-catalog products with a price: ${withPrice}`);
  }

  report.summary = { created, updated, skipped, errors: report.errors.length };
  console.log("\nImport summary:");
  console.log(`  Created: ${created}`);
  console.log(`  Updated: ${updated}`);
  console.log(`  Skipped: ${skipped}`);
  console.log(`  Errors: ${report.errors.length}`);

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`\nReport: ${REPORT_PATH}`);

  await mongoose.disconnect();
  console.log("Disconnected.");
}

main().catch(async (error) => {
  console.error("Import failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});