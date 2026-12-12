import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import mongoose from "mongoose";
import sharp from "sharp";
import { v2 as cloudinary } from "cloudinary";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";
import { PRODUCT_PLACEHOLDER_IMAGE } from "../src/lib/product-image";

dotenv.config({ path: ".env.local" });

/**
 * Imports the updated electronics catalogue
 * ("dataset/Electronics_Catalogue_Updated.docx") into the catalogue.
 *
 * The document carries one row per product with the name, a description, a
 * spec table, the embedded photo(s) and the retail price in RWF. The earlier
 * draft import of the same catalogue (scripts/import-new-docx.ts) was off by
 * one row, so this script is an upsert keyed on the product name: it repairs
 * the specs, prices, photos and categories of the 24 products already in the
 * database and adds the one product that was missing (0.33 ohm 5W wirewound
 * power resistor).
 *
 * Categories are filed under Electronics. "Voltage Regulators" does not exist
 * in the category tree yet, so it is created here (with a placeholder card and
 * banner, same convention as scripts/create-super-categories.ts).
 *
 * Product photos already live on Cloudinary under solarhome/new-catalog (the
 * draft import uploaded the exact same media files), so existing URLs are
 * reused and only genuinely missing ones are uploaded.
 *
 * Run with: npx tsx scripts/import-electronics-catalogue-updated.ts [--force]
 * (dry-run by default, like scripts/import-new-docx.ts)
 */

const DOCX = "dataset/Electronics_Catalogue_Updated.docx";
const PLACEHOLDER_IMAGE = PRODUCT_PLACEHOLDER_IMAGE;
const SOURCE_DATE = "08/12/2026";
const APPLY = process.argv.includes("--force");
const DRY_RUN = !APPLY;
const REPORT_PATH = DRY_RUN
  ? "/tmp/opencode/electronics-catalogue-import-report-dry-run.json"
  : "/tmp/opencode/electronics-catalogue-import-report.json";
const CLOUDINARY_FOLDER = "solarhome/new-catalog";
const CATEGORY_IMAGE_DIR = path.join("public", "images", "categories");

/**
 * Product names as they appear in the document. Used to sanity-check the
 * parse before anything is written.
 */
const EXPECTED_NAMES = [
  "CRG60T60AK3HD – 600V 60A IGBT Transistor",
  "FMH23N50E – 500V 23A N-Channel Power MOSFET",
  "IRFP064NPBF – 55V 110A N-Channel Power MOSFET",
  "TOP256YN – 700V Off-Line Switching Power Supply IC",
  "IRF3710PbF – 100V 57A N-Channel Power MOSFET",
  "TDA2030 – Audio Power Amplifier IC",
  "TDA2050 – Audio Power Amplifier IC",
  "JRC4558 DIP – Dual Operational Amplifier IC",
  "JRC4558 SMD – Dual Operational Amplifier IC",
  "JRC4580 DIP – Dual Low-Noise Operational Amplifier IC",
  "JRC4580 SMD – Dual Low-Noise Operational Amplifier IC",
  "JRC4560 DIP – Dual Operational Amplifier IC",
  "JRC4560 SMD – Dual Operational Amplifier IC",
  "TL494CN DIP – PWM Switching Controller IC",
  "LA78040B – Vertical Deflection Output IC",
  "2SA1943 – PNP Power Audio Transistor",
  "2SC5200 – NPN Power Audio Transistor",
  "TIP42C – PNP Power Transistor",
  "TIP41C – NPN Power Transistor",
  "L7815 – 15V Positive Voltage Regulator IC",
  "L7915 – 15V Negative Voltage Regulator IC",
  "LM2596S-5.0 – 5V Step-Down Voltage Regulator IC",
  "TIP132 – NPN Darlington Power Transistor",
  "NTC 10D-20 – 10Ω Inrush Current Limiting Thermistor",
  "0.33Ω 5W Wirewound Power Resistor",
];

/**
 * Leaf category per product, keyed by the model token (first word of the
 * document's product name). "voltage-regulators" is created by this script.
 */
const CATEGORY_BY_MODEL: Record<string, string> = {
  crg60t60ak3hd: "igbts",
  fmh23n50e: "mosfets",
  irfp064npbf: "mosfets",
  irf3710pbf: "mosfets",
  top256yn: "integrated-circuits",
  tda2030: "audio",
  tda2050: "audio",
  jrc4558: "integrated-circuits",
  jrc4580: "integrated-circuits",
  jrc4560: "integrated-circuits",
  tl494cn: "integrated-circuits",
  la78040b: "integrated-circuits",
  "2sa1943": "transistors",
  "2sc5200": "transistors",
  tip42c: "transistors",
  tip41c: "transistors",
  tip132: "transistors",
  l7815: "voltage-regulators",
  l7915: "voltage-regulators",
  "lm2596s-5.0": "voltage-regulators",
  ntc: "sensors-modules",
  "0.33ω": "resistors",
};

/** Category the script creates when it is missing from the tree. */
const NEW_CATEGORY = {
  name: "Voltage Regulators",
  slug: "voltage-regulators",
  description:
    "Fixed and adjustable voltage regulator ICs and modules: three-terminal regulators, negative regulators and step-down switching regulators.",
  showOnHome: false,
  accent: "#0e7490",
};

type ParsedProduct = {
  name: string;
  description: string[];
  applications: string[];
  specs: Array<{ label: string; value: string }>;
  imageFiles: string[];
  price: number | null;
};

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

const unescapeXml = (value: string): string =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, String.fromCharCode(34))
    .replace(/&apos;/g, String.fromCharCode(39))
    .replace(/&amp;/g, "&");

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
 * Returns the outermost <tag>…</tag> blocks of an XML fragment. Nested blocks
 * of the same tag (a spec table inside the catalogue table, a cell inside a
 * row) are skipped, which is what keeps the row/table structure intact.
 */
function topLevelBlocks(xml: string, tag: string): string[] {
  const openRe = new RegExp(`<${tag}(?=[ >])`, "g");
  const closeRe = new RegExp(`</${tag}>`, "g");
  const events: Array<{ pos: number; type: "open" | "close" }> = [];
  for (const match of xml.matchAll(openRe)) events.push({ pos: match.index ?? 0, type: "open" });
  for (const match of xml.matchAll(closeRe)) events.push({ pos: match.index ?? 0, type: "close" });
  events.sort((a, b) => a.pos - b.pos);

  const blocks: string[] = [];
  let depth = 0;
  let start = -1;
  const closeLength = `</${tag}>`.length;
  for (const event of events) {
    if (event.type === "open") {
      if (depth === 0) start = event.pos;
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        blocks.push(xml.slice(start, event.pos + closeLength));
        start = -1;
      }
    }
  }
  return blocks;
}

function extractText(xml: string): string {
  // The tag must be exactly <w:t> (optionally with attributes): a looser
  // pattern would also match <w:tcW>, <w:tcPr>, <w:tbl> … and swallow the
  // surrounding XML as "text".
  return unescapeXml([...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join(""));
}

function paragraphTexts(xml: string): string[] {
  return topLevelBlocks(xml, "w:p")
    .map((block) => clean(extractText(block)))
    .filter((text) => text.length > 0);
}

function removeBlocks(xml: string, blocks: string[]): string {
  let out = xml;
  for (const block of blocks) out = out.replace(block, "");
  return out;
}

function detectImageMime(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  throw new Error("Unsupported image type in docx media.");
}

/**
 * Walks the catalogue table: one product per row, with the name/description
 * cell (holding the nested spec table), the image cell and the price cell.
 */
function parseDocx(): { products: ParsedProduct[]; mediaDir: string } {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "electronics-catalogue-"));
  const mediaDir = path.join(workDir, "word", "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  execFileSync("unzip", ["-o", "-q", DOCX, "-d", workDir]);

  const doc = fs.readFileSync(path.join(workDir, "word", "document.xml"), "utf8");
  const rels = fs.readFileSync(path.join(workDir, "word", "_rels", "document.xml.rels"), "utf8");

  const relMap = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(match[1], match[2]);
  }

  const outerTables = topLevelBlocks(doc, "w:tbl");
  if (outerTables.length === 0) throw new Error("No catalogue table found in the docx.");
  const rows = topLevelBlocks(outerTables[0], "w:tr");
  console.log(`Catalogue rows found: ${rows.length}`);

  const products: ParsedProduct[] = [];

  for (const row of rows) {
    const cells = topLevelBlocks(row, "w:tc");
    if (cells.length < 3) continue;

    // The spec table lives inside the name cell; take it out first so the
    // remaining paragraphs are the name, description, applications and notes.
    const specTables = topLevelBlocks(cells[0], "w:tbl");
    const textOnlyCell = removeBlocks(cells[0], specTables);
    const lines = paragraphTexts(textOnlyCell);
    if (lines.length === 0) continue;

    const name = lines[0];
    if (/^name and description/i.test(name)) continue; // header row

    const description: string[] = [];
    const applications: string[] = [];
    let collectingApplications = false;

    for (const line of lines.slice(1)) {
      if (/^(technical specifications|essential technical specifications)$/i.test(line)) {
        collectingApplications = false;
        continue;
      }
      if (/^applications$/i.test(line)) {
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
        !/^(technical note|note|typical pin|pin identification|datasheet|manufacturer|description|complementary)\b/i.test(line)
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
      for (const specRow of topLevelBlocks(table, "w:tr")) {
        const specCells = topLevelBlocks(specRow, "w:tc");
        if (specCells.length < 2) continue;
        const label = clean(extractText(specCells[0]));
        const value = clean(extractText(specCells[1]));
        if (!label || !value) continue;
        if (/^(parameter|specification)$/i.test(label)) continue;
        specs.push({ label, value });
      }
    }

    const imageFiles = [...cells[1].matchAll(/<a:blip[^>]*r:embed="([^"]+)"/g)]
      .map((match) => relMap.get(match[1]))
      .filter((target): target is string => Boolean(target))
      .map((target) => path.basename(target));

    const price = parsePrice(extractText(cells[2]));

    products.push({ name, description, applications, specs, imageFiles, price });
  }

  return { products, mediaDir };
}

async function uploadImage(mediaDir: string, mediaFile: string): Promise<{ url: string; thumbUrl: string }> {
  const buffer = fs.readFileSync(path.join(mediaDir, mediaFile));
  const mimeType = detectImageMime(buffer);
  const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
  const publicId = `catalogue-${path.parse(mediaFile).name}`;

  const result = await cloudinary.uploader.upload(dataUri, {
    folder: CLOUDINARY_FOLDER,
    public_id: publicId,
    resource_type: "image",
    format: "webp",
    quality: "auto:good",
    transformation: [{ width: 1800, height: 1800, crop: "limit" }],
    overwrite: true,
    invalidate: true,
  });

  const thumbUrl = cloudinary.url(result.public_id, {
    width: 480,
    height: 480,
    crop: "fill",
    format: "webp",
    quality: "auto:good",
  });

  return { url: result.secure_url, thumbUrl };
}

/**
 * Photos for this catalogue were uploaded by the draft import under
 * solarhome/new-catalog with deterministic public ids ("new-image1" …
 * "new-image29"), so reuse those assets and only upload what is missing.
 */
async function resolveImages(
  mediaDir: string,
  mediaFiles: string[],
): Promise<{ urls: Map<string, { url: string; thumbUrl: string }>; uploaded: string[]; missing: string[] }> {
  const urls = new Map<string, { url: string; thumbUrl: string }>();
  const missing: string[] = [];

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
    const number = path.parse(mediaFile).name.replace(/\D/g, "");
    const publicId = `${CLOUDINARY_FOLDER}/new-image${number}`;
    if (existing.has(publicId)) {
      urls.set(mediaFile, {
        url: cloudinary.url(publicId, { secure: true }).toString(),
        thumbUrl: cloudinary.url(publicId, {
          width: 480,
          height: 480,
          crop: "fill",
          format: "webp",
          quality: "auto:good",
        }),
      });
      continue;
    }
    missing.push(mediaFile);
    if (APPLY) {
      const result = await uploadImage(mediaDir, mediaFile);
      urls.set(mediaFile, result);
      uploaded.push(mediaFile);
    } else {
      urls.set(mediaFile, { url: `(dry-run) would upload ${mediaFile} -> ${publicId}`, thumbUrl: "" });
    }
  }

  return { urls, uploaded, missing };
}

/** Placeholder card + banner for the new category, matching create-super-categories.ts. */
async function generateCategoryImages(seed: { name: string; slug: string; accent: string }): Promise<{
  image: string;
  bannerImage: string;
}> {
  const imageFile = path.join(CATEGORY_IMAGE_DIR, `${seed.slug}.jpg`);
  const bannerFile = path.join(CATEGORY_IMAGE_DIR, `banner-${seed.slug}.jpg`);
  const AMP = String.fromCharCode(38) + "amp;";
  const escapeXml = (value: string): string => value.split("&").join(AMP);

  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="#f3f6fa"/>
  <rect x="30" y="30" width="740" height="740" fill="none" stroke="#e9edf3" stroke-width="6" rx="28"/>
  <circle cx="400" cy="330" r="150" fill="${seed.accent}" opacity="0.14"/>
  <circle cx="400" cy="330" r="150" fill="none" stroke="${seed.accent}" stroke-width="14"/>
  <path d="M400 210v240M310 270h180M310 390h180" stroke="${seed.accent}" stroke-width="16" stroke-linecap="round"/>
  <text x="400" y="580" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="56" font-weight="700" fill="#01264e">${escapeXml(seed.name)}</text>
  <text x="400" y="640" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="#5b6b80">Category</text>
</svg>`;

  const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="400" viewBox="0 0 1600 400">
  <rect x="0" y="0" width="18" height="400" fill="${seed.accent}"/>
  <circle cx="200" cy="200" r="90" fill="${seed.accent}" opacity="0.16"/>
  <circle cx="200" cy="200" r="90" fill="none" stroke="${seed.accent}" stroke-width="10"/>
  <path d="M200 150v100M165 175h70M165 225h70" stroke="${seed.accent}" stroke-width="12" stroke-linecap="round"/>
  <text x="360" y="270" font-family="Helvetica, Arial, sans-serif" font-size="72" font-weight="700" fill="#01264e">${escapeXml(seed.name)}</text>
</svg>`;

  if (APPLY) {
    fs.mkdirSync(CATEGORY_IMAGE_DIR, { recursive: true });
    if (!fs.existsSync(imageFile)) {
      await sharp(Buffer.from(card)).flatten({ background: "#f3f6fa" }).jpeg({ quality: 88 }).toFile(imageFile);
    }
    if (!fs.existsSync(bannerFile)) {
      await sharp(Buffer.from(banner)).flatten({ background: "#f3f6fa" }).jpeg({ quality: 88 }).toFile(bannerFile);
    }
  }

  return {
    image: `/images/categories/${seed.slug}.jpg`,
    bannerImage: `/images/categories/banner-${seed.slug}.jpg`,
  };
}

function modelTokenOf(name: string): string {
  const first = name.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (/^0\.33/.test(name.toLowerCase())) return "0.33ω";
  return first;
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

  // Sanity-check the parse against the known catalogue before writing.
  const parsedNames = new Set(products.map((product) => normalizeName(product.name)));
  for (const expected of EXPECTED_NAMES) {
    if (!parsedNames.has(normalizeName(expected))) {
      console.warn(`  ! Expected product not parsed: ${expected}`);
    }
  }
  for (const product of products) {
    if (!EXPECTED_NAMES.some((expected) => normalizeName(expected) === normalizeName(product.name))) {
      console.warn(`  ! Unexpected product parsed: ${product.name}`);
    }
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected to MongoDB.");

  // --- Categories -----------------------------------------------------------
  const categories = await Category.find({}).select("name slug parent order image bannerImage").lean();
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));
  const electronics = categoryBySlug.get("electronics");
  if (!electronics) throw new Error('Super category "electronics" not found; run scripts/create-super-categories.ts first.');

  const neededSlugs = [...new Set(products.map((product) => CATEGORY_BY_MODEL[modelTokenOf(product.name)] ?? ""))];
  for (const slug of neededSlugs) {
    if (!slug) throw new Error(`No category mapping for a product; check CATEGORY_BY_MODEL.`);
  }
  const missingSlugs = neededSlugs.filter((slug) => !categoryBySlug.has(slug));
  const categoriesCreated: string[] = [];
  for (const slug of missingSlugs) {
    if (slug !== NEW_CATEGORY.slug) {
      throw new Error(`Category "${slug}" is missing from the database and is not one this script creates.`);
    }
    if (APPLY) {
      const maxOrder =
        categories
          .filter((category) => String(category.parent ?? "") === String(electronics._id))
          .reduce((max, category) => Math.max(max, category.order ?? 0), 0) + 10;
      const images = await generateCategoryImages(NEW_CATEGORY);
      await Category.create({
        name: NEW_CATEGORY.name,
        slug: NEW_CATEGORY.slug,
        description: NEW_CATEGORY.description,
        showOnHome: NEW_CATEGORY.showOnHome,
        order: maxOrder,
        parent: electronics._id,
        active: true,
        slugHistory: [],
        image: images.image,
        bannerImage: images.bannerImage,
        seoTitle: "",
        seoDescription: "",
        noindex: false,
        googleProductCategory: "",
      });
      console.log(`  + Created category ${NEW_CATEGORY.name} (${NEW_CATEGORY.slug}) under Electronics.`);
    } else {
      console.log(`  + Would create category ${NEW_CATEGORY.name} (${NEW_CATEGORY.slug}) under Electronics.`);
    }
    categoriesCreated.push(NEW_CATEGORY.slug);
    categoryBySlug.set(NEW_CATEGORY.slug, {
      _id: new mongoose.Types.ObjectId(),
      name: NEW_CATEGORY.name,
      slug: NEW_CATEGORY.slug,
    } as (typeof categories)[number]);
  }

  // --- Photos ---------------------------------------------------------------
  const neededImages = [...new Set(products.flatMap((product) => product.imageFiles))];
  console.log(`\nResolving ${neededImages.length} embedded photos on Cloudinary (${CLOUDINARY_FOLDER})...`);
  const { urls: imageUrls, uploaded, missing } = await resolveImages(mediaDir, neededImages);
  console.log(
    `  Reused ${neededImages.length - missing.length} hosted photos${
      APPLY ? `, uploaded ${uploaded.length}` : missing.length ? `, ${missing.length} missing (would upload)` : ""
    }.`,
  );

  // --- Products -------------------------------------------------------------
  const existingProducts = await Product.find({}).select("name mpn slug image tags category stock status").lean();
  const existingByName = new Map(existingProducts.map((product) => [normalizeName(product.name), product]));

  const maxSku = (
    await Product.find({ mpn: /^SHS-\d+$/ }).select("mpn").sort({ mpn: -1 }).limit(1).lean()
  )[0]?.mpn;
  let nextSkuNumber = maxSku ? Number(String(maxSku).replace("SHS-", "")) + 1 : 1;
  console.log(`Next SKU: SHS-${String(nextSkuNumber).padStart(4, "0")}`);

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    parsed: products.map((product) => ({
      name: product.name,
      price: product.price,
      specs: product.specs,
      applications: product.applications,
      description: product.description,
      imageFiles: product.imageFiles,
      category: CATEGORY_BY_MODEL[modelTokenOf(product.name)],
    })),
    created: [] as Array<{ sku: string; name: string; category: string; price: number | null; action: string }>,
    updated: [] as Array<{ sku: string; name: string; category: string; price: number | null; changes: string[] }>,
    skipped: [] as Array<{ name: string; reason: string }>,
    errors: [] as string[],
    categoriesCreated,
    summary: { created: 0, updated: 0, skipped: 0, errors: 0 },
  };

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const product of products) {
    const categorySlug = CATEGORY_BY_MODEL[modelTokenOf(product.name)];
    const category = categoryBySlug.get(categorySlug);
    if (!category) {
      skipped += 1;
      report.skipped.push({ name: product.name, reason: `Category "${categorySlug}" not found.` });
      continue;
    }

    const price = product.price;
    const mediaFiles = product.imageFiles;
    const images = mediaFiles
      .map((mediaFile) => imageUrls.get(mediaFile))
      .filter((entry): entry is { url: string; thumbUrl: string } => Boolean(entry));
    const image = images[0]?.url ?? PLACEHOLDER_IMAGE;

    const descriptionParts = [
      ...product.description,
      `Category: ${category.name}.`,
      price !== null
        ? `Retail price: RWF ${formatNumber(price)}.`
        : "Retail price is not listed in the source catalogue — confirm with the shop.",
      `Source: updated electronics catalogue, ${SOURCE_DATE}.`,
    ];
    const description = descriptionParts.join("\n\n");

    const specs = [
      ...product.specs,
      { label: "Retail price (RWF)", value: price !== null ? formatNumber(price) : "Not listed" },
      { label: "Category", value: category.name },
      { label: "Source", value: `Updated electronics catalogue, ${SOURCE_DATE}` },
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
      tags: ["new-catalog", category.slug],
    };

    if (existing) {
      const changes: string[] = [];
      const priceChanged = (existing as { price?: number | null }).price !== price;
      if (priceChanged) changes.push(`price ${(existing as { price?: number | null }).price} -> ${price ?? "null"}`);
      const categoryChanged = String((existing as { category?: unknown }).category ?? "") !== String(category._id);
      if (categoryChanged) changes.push(`category -> ${category.name}`);
      if (mediaFiles.length === 0) changes.push("no photo in catalogue; placeholder image applied");
      if (shared.specs.length > 0) changes.push(`specs refreshed (${shared.specs.length} entries)`);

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
        changes,
      });
      console.log(
        `  UPDATE ${existing.mpn} ${product.name} [${category.name}] ${price !== null ? `RWF ${formatNumber(price)}` : "price on request"}${
          mediaFiles.length ? "" : " (no photo in catalogue)"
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
      tags: ["new-catalog", category.slug],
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

    created += 1;
    report.created.push({ sku, name: product.name, category: category.name, price, action: "created" });
    console.log(
      `  CREATE ${sku} ${product.name} [${category.name}] ${price !== null ? `RWF ${formatNumber(price)}` : "price on request (not listed)"}`,
    );
  }

  if (APPLY) {
    console.log("\nDatabase verification:");
    for (const slug of neededSlugs) {
      const count = await Product.countDocuments({ tags: slug });
      console.log(`  Products tagged "${slug}": ${count}`);
    }
    const withPrice = await Product.countDocuments({ tags: "new-catalog", price: { $gt: 0 } });
    console.log(`  new-catalog products with a price: ${withPrice}`);
  }

  report.summary = { created, updated, skipped, errors: report.errors.length };
  console.log("\nImport summary:");
  console.log(`  Created: ${created}`);
  console.log(`  Updated: ${updated}`);
  console.log(`  Skipped: ${skipped}`);
  console.log(`  Errors: ${report.errors.length}`);
  if (categoriesCreated.length) console.log(`  Categories created: ${categoriesCreated.join(", ")}`);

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