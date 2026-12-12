import dotenv from "dotenv";
import crypto from "node:crypto";
import fs from "node:fs";
import mongoose from "mongoose";
import XLSX from "xlsx";
import { v2 as cloudinary } from "cloudinary";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";
import { PRODUCT_PLACEHOLDER_IMAGE } from "../src/lib/product-image";

dotenv.config({ path: ".env.local" });

/**
 * Additive import for the full Nyereka Tech catalogue harvest
 * ("dataset/nyereka_products_categorized.xlsx").
 *
 * The sheet carries 2,792 rows: name, RWF price, previous price, description,
 * image URLs, stock, source URL and a suggested category. Products already in
 * the database (matched by name) are repaired — the earlier partial import
 * left many of them without a price or photo — and everything else is added.
 * Nothing is ever deleted, and rows that repeat a name keep their first
 * occurrence.
 *
 * Photos are hosted on nyerekatech.com. Each one is fetched and re-hosted on
 * Cloudinary under solarhome/nyereka with a deterministic public id derived
 * from the URL, so re-runs resume instead of re-uploading (the resume state
 * lives in /tmp/opencode/nyereka-image-state.json).
 *
 * The workbook's own categories ("Electronic Components > Integrated
 * Circuits", "Sensors > Sensors", "Tools & Power > Soldering & Rework", …)
 * are mapped onto the existing Electronics / Solar System leaves; unmapped
 * names fall back to keyword rules and then to Accessories.
 *
 * Run with: npm exec tsx scripts/import-nyereka-catalog.ts [--force]
 * (dry-run by default, like the other import scripts)
 */

const EXCEL_PATH = "dataset/nyereka_products_categorized.xlsx";
const SOURCE_DATE = "12/12/2026";
const SOURCE_LABEL = "Nyereka Tech catalogue (nyerekatech.com)";
const APPLY = process.argv.includes("--force");
const REPORT_PATH = APPLY
  ? "/tmp/opencode/nyereka-catalog-import-report.json"
  : "/tmp/opencode/nyereka-catalog-import-report-dry-run.json";
const IMAGE_STATE_PATH = "/tmp/opencode/nyereka-image-state.json";
const CLOUDINARY_FOLDER = "solarhome/nyereka";
const PLACEHOLDER_IMAGE = PRODUCT_PLACEHOLDER_IMAGE;
/** Rows are inserted in batches of this size for progress logging. */
const PROGRESS_EVERY = 100;

type ImageEntry = { url: string; thumbUrl: string };
type ImageState = Record<string, ImageEntry>;

type CatalogRow = {
  name: string;
  price: number | null;
  oldPrice: number | null;
  description: string;
  imageUrl: string;
  extraImageUrls: string[];
  stock: number;
  sourceUrl: string;
  finalCategory: string;
  subcategory: string;
  sourceId: string;
};

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

const normalizeName = (value: string): string => clean(value).toLowerCase();

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90)
    .replace(/-$/g, "");

const formatNumber = (value: number): string => new Intl.NumberFormat("en-US").format(value);

// Written without literal entities so the source stays ASCII-safe.
const AMP = String.fromCharCode(38);
const stripHtml = (value: string): string =>
  value
    .replace(/<[^>]*>/g, " ")
    .split(`${AMP}lt;`).join("<")
    .split(`${AMP}gt;`).join(">")
    .split(`${AMP}quot;`).join(String.fromCharCode(34))
    .split(`${AMP}apos;`).join("'")
    .split(`${AMP}amp;`).join(AMP)
    .split(`${AMP}nbsp;`).join(" ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Leaf category per workbook subcategory. Checked before the final-category
 * map because it is more specific.
 */
const SUBCATEGORY_MAP: Record<string, string> = {
  "Integrated Circuits": "integrated-circuits",
  "Switches & Buttons": "switches",
  Fuses: "accessories",
  "LEDs & Lamps": "optoelectronics-sensors",
  "Transistors, MOSFETs & Thyristors": "transistors",
  "Breadboards & PCBs": "accessories",
  Potentiometers: "potentiometers",
  Capacitors: "capacitors",
  Relays: "switches",
  "Crystals & Inductors": "accessories",
  "Voltage Regulators": "voltage-regulators",
  Resistors: "resistors",
  Diodes: "diodes-rectifiers",
  "Heatsinks & Cooling": "accessories",
  "Buzzers & Speakers": "audio",
  Sensors: "sensors-modules",
  "Robot Kits & Parts": "motors-pumps",
  "Motors, Pumps & Fans": "motors-pumps",
  "Communication Modules": "microcontrollers-boards",
  "General Modules": "sensors-modules",
  "Power Modules": "voltage-regulators",
  "Relay Modules": "switches",
  "Motor Drivers": "motors-pumps",
  "Smart Switches & Controllers": "switches",
  "Soldering & Rework": "tools-equipment",
  "Power Supplies & Adapters": "accessories",
  "Test & Measurement": "tools-equipment",
  "Hand Tools & Consumables": "tools-equipment",
  "Batteries & Holders": "solar-batteries",
  "ESP / NodeMCU": "microcontrollers-boards",
  "Other Dev Boards": "microcontrollers-boards",
  "CNC & Printer Parts": "accessories",
  "Displays & Screens": "displays",
  "Cables & Wires": "accessories",
  "Incubators & Poultry": "home-appliances",
  Arduino: "microcontrollers-boards",
  "Drone Parts": "accessories",
  "3D Printers & Services": "accessories",
  "Raspberry Pi": "microcontrollers-boards",
  Devices: "home-appliances",
  "Computer Accessories": "accessories",
  "Phone Accessories": "accessories",
};

/** Leaf category per workbook final (top-level) category. */
const FINAL_CATEGORY_MAP: Record<string, string> = {
  "Tools & Power": "tools-equipment",
  Sensors: "sensors-modules",
  Connectors: "accessories",
  "Raspberry Pi": "microcontrollers-boards",
  "Development Board": "microcontrollers-boards",
  "Arduino Boards & Kits": "microcontrollers-boards",
  "Arduino Boards & Kits | Uno, Nano, Mega": "microcontrollers-boards",
  "Arduino Genuine": "microcontrollers-boards",
  "AgriTech & Smart Farming": "home-appliances",
  "Drone / Parts": "accessories",
  "3D printer / CNC Parts": "accessories",
  "3D Printer": "accessories",
  Batteries: "solar-batteries",
  "Displays and screens": "displays",
  "Cables and adapters": "accessories",
  "Phone and Tablet Accessories": "accessories",
  Filaments: "accessories",
  "Electronic Module": "sensors-modules",
  Motors: "motors-pumps",
  "Robotic & Electromechanical": "motors-pumps",
  "Computer accessories": "accessories",
  "Computer accessorries": "accessories",
  "LED bulbs": "solar-lighting",
  "Interior LED lamps": "solar-lighting",
  NodeMCU: "microcontrollers-boards",
  "ESP32 NodeMCU Advanced Development Kits": "microcontrollers-boards",
  "Integrated circuits": "integrated-circuits",
  Communication: "sensors-modules",
  "Artificial intelligence": "microcontrollers-boards",
  "Temperature & Humidity Sensors": "sensors-modules",
  "Environmental Sensors": "sensors-modules",
  "Sound and Vibration Sensors": "sensors-modules",
  "Gas & Air Quality Sensors": "sensors-modules",
  "Ni-MH, Gel & Li-Ion batteries": "solar-batteries",
  "Passive elements": "accessories",
  "Seeed Boards": "microcontrollers-boards",
  "Breakout Boards": "microcontrollers-boards",
  "Wire-to-Board Connectors": "accessories",
  Tools: "tools-equipment",
  "Soldering irons": "tools-equipment",
  "LED Module": "optoelectronics-sensors",
  "3D Printed & Gifts": "accessories",
  "Accessories for batteries": "accessories",
  "Relay Module & Switches": "switches",
  "Relay Module": "switches",
  "Mounting components": "accessories",
  Propeller: "accessories",
  Multiplexers: "integrated-circuits",
  "Incubators and Hatchery Equipment": "home-appliances",
  Diodes: "diodes-rectifiers",
  "Raspberry Pi Pico": "microcontrollers-boards",
  "Raspberry Pi Kit": "microcontrollers-boards",
  "Raspberry Pi Accessories": "microcontrollers-boards",
};

/** Keyword fallbacks for names the workbook left uncategorized. */
const KEYWORD_RULES: Array<{ pattern: RegExp; slug: string }> = [
  { pattern: /solar panel|photovoltaic|solar module/i, slug: "solar-panels" },
  { pattern: /solar inverter|power inverter/i, slug: "solar-inverters" },
  { pattern: /charge controller|mppt/i, slug: "charge-controllers" },
  { pattern: /solar light|solar lamp|street light|flood light/i, slug: "solar-lighting" },
  { pattern: /solar batter|lifepo4|gel battery/i, slug: "solar-batteries" },
  { pattern: /resistor/i, slug: "resistors" },
  { pattern: /capacitor|\bcap\b/i, slug: "capacitors" },
  { pattern: /mosfet|\birf\s?\d|\bsvf\d|\bfqp\d|\brjp\s?\d|\b2sk\b|\b2sj\b/i, slug: "mosfets" },
  { pattern: /igbt/i, slug: "igbts" },
  { pattern: /transistor|\btip\d|\bbc\d|\b2n\d|\b2sc\d|\b2sa\d|\bs90\d|\bmpsa\d/i, slug: "transistors" },
  { pattern: /diode|rectifier|zener|bridg/i, slug: "diodes-rectifiers" },
  { pattern: /potentiometer|trimmer|variable resistor/i, slug: "potentiometers" },
  { pattern: /voltage regulator|l78\d|l79\d|lm2596|ams1117|7805|7905/i, slug: "voltage-regulators" },
  { pattern: /relay/i, slug: "switches" },
  { pattern: /switch|button/i, slug: "switches" },
  { pattern: /display|screen|oled|\blcd\b|7.?segment/i, slug: "displays" },
  { pattern: /\bled\b|light|lamp|bulb|infrared emitter/i, slug: "optoelectronics-sensors" },
  { pattern: /speaker|buzzer|audio|amplifier|microphone|\bsound\b/i, slug: "audio" },
  { pattern: /motor|pump|fan|servo|stepper|solenoid/i, slug: "motors-pumps" },
  { pattern: /arduino|esp8266|esp32|nodemcu|raspberry|development board|dev board|microcontroller|stm32|\bfpga\b|\bpic\b/i, slug: "microcontrollers-boards" },
  { pattern: /sensor|detector|probe|module/i, slug: "sensors-modules" },
  { pattern: /multimeter|soldering|screwdriver|plier|cutter|heat shrink|flux|glue|cable tie|tool/i, slug: "tools-equipment" },
  { pattern: /operational amplifier|op.?amp|logic|integrated circuit|\bic\b|chip/i, slug: "integrated-circuits" },
  { pattern: /fridge|kettle|blender|incubator|appliance|kitchen/i, slug: "home-appliances" },
  { pattern: /battery|batteries|charger|power bank/i, slug: "solar-batteries" },
  { pattern: /cable|wire|jumper|connector|adapter|header|socket|terminal|usb/i, slug: "accessories" },
  { pattern: /fuse|heatsink|mount|bracket|screw|stand|case|enclosure|\bbox\b|\bbag\b|\bpcb\b|breadboard/i, slug: "accessories" },
];

const DEFAULT_CATEGORY_SLUG = "accessories";

function categorySlugFor(row: CatalogRow): string {
  const sub = clean(row.subcategory);
  if (sub && SUBCATEGORY_MAP[sub]) return SUBCATEGORY_MAP[sub];
  const final = clean(row.finalCategory);
  if (final && FINAL_CATEGORY_MAP[final]) return FINAL_CATEGORY_MAP[final];

  // "Transistors, MOSFETs & Thyristors" splits further on the product name.
  const name = row.name;
  if (/mosfet|\birf\s?\d|\bsvf\d|\bfqp\d|\brjp\s?\d|\b2sk\b|\b2sj\b/i.test(name)) return "mosfets";
  if (/igbt/i.test(name)) return "igbts";

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(name)) return rule.slug;
  }
  return DEFAULT_CATEGORY_SLUG;
}

function parsePrice(value: unknown): number | null {
  const num = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function splitUrls(value: unknown): string[] {
  return String(value ?? "")
    .split(/[\s,]+/)
    .map((url) => url.trim())
    .filter((url) => /^https?:\/\//i.test(url));
}

function statusForStock(stock: number): "in_stock" | "low_stock" | "out_of_stock" {
  if (stock <= 0) return "out_of_stock";
  if (stock <= 5) return "low_stock";
  return "in_stock";
}

function shortDescriptionFor(description: string, name: string): string {
  const source = description || `${name}. Contact us for the full specifications, current price and availability.`;
  const firstSentence = source.split(/(?<=[.!?])\s+/)[0] ?? source;
  if (firstSentence.length <= 200) return firstSentence;
  const cut = firstSentence.slice(0, 200);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function readCatalog(): CatalogRow[] {
  if (!fs.existsSync(EXCEL_PATH)) throw new Error(`Excel file not found: ${EXCEL_PATH}`);
  const workbook = XLSX.readFile(EXCEL_PATH);
  const sheet = workbook.Sheets["Products"];
  if (!sheet) throw new Error('Excel sheet "Products" not found');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
  const dataRows = rows.slice(1).filter((row) => clean(row[2]));

  return dataRows.map((row) => ({
    name: clean(row[2]),
    price: parsePrice(row[3]),
    oldPrice: parsePrice(row[4]),
    description: stripHtml(String(row[5] ?? "")),
    imageUrl: clean(row[6]),
    extraImageUrls: splitUrls(row[7]),
    stock: Number(row[10] ?? 0) || 0,
    sourceUrl: clean(row[13]),
    finalCategory: clean(row[14]),
    subcategory: clean(row[16]),
    sourceId: clean(row[1]),
  }));
}

function loadImageState(): ImageState {
  try {
    return JSON.parse(fs.readFileSync(IMAGE_STATE_PATH, "utf8")) as ImageState;
  } catch {
    return {};
  }
}

function saveImageState(state: ImageState): void {
  fs.mkdirSync("/tmp/opencode", { recursive: true });
  fs.writeFileSync(IMAGE_STATE_PATH, JSON.stringify(state));
}

/** Lists every asset already hosted under the import folder (paged). */
async function listHostedPublicIds(): Promise<Set<string>> {
  const hosted = new Set<string>();
  let cursor: string | undefined;
  do {
    const result = await cloudinary.api.resources({
      type: "upload",
      prefix: `${CLOUDINARY_FOLDER}/`,
      max_results: 500,
      ...(cursor ? { next_cursor: cursor } : {}),
    });
    for (const resource of result.resources ?? []) hosted.add(resource.public_id as string);
    cursor = result.next_cursor as string | undefined;
  } while (cursor);
  return hosted;
}

async function uploadImage(sourceUrl: string, publicId: string): Promise<ImageEntry> {
  const result = await cloudinary.uploader.upload(sourceUrl, {
    folder: CLOUDINARY_FOLDER,
    public_id: publicId,
    resource_type: "image",
    format: "webp",
    quality: "auto:good",
    transformation: [{ width: 1800, height: 1800, crop: "limit" }],
    overwrite: false,
    invalidate: false,
  });
  const thumbUrl = cloudinary.url(result.public_id, {
    width: 480,
    height: 480,
    crop: "fill",
    format: "webp",
    quality: "auto:good",
  });
  return { url: result.secure_url, thumbUrl: thumbUrl.toString() };
}

/**
 * Resolves every photo the catalog needs. Assets already on Cloudinary (from
 * an earlier run) are reused; the rest are fetched from nyerekatech.com and
 * re-hosted. The resume state is flushed regularly so an interrupted run
 * continues where it stopped.
 */
async function resolveImages(
  urls: string[],
): Promise<{ urls: Map<string, ImageEntry>; uploaded: number; wouldUpload: number; failed: string[] }> {
  const resolved = new Map<string, ImageEntry>();
  const failed: string[] = [];
  let uploaded = 0;
  let wouldUpload = 0;

  const state = loadImageState();
  let hosted: Set<string> | null = null;

  for (const [index, url] of urls.entries()) {
    if (state[url]) {
      resolved.set(url, state[url]);
      continue;
    }
    const publicId = `${CLOUDINARY_FOLDER}/ny-${crypto.createHash("md5").update(url).digest("hex").slice(0, 20)}`;
    if (hosted === null) hosted = await listHostedPublicIds();
    if (hosted.has(publicId)) {
      const entry: ImageEntry = {
        url: cloudinary.url(publicId, { secure: true }).toString(),
        thumbUrl: cloudinary
          .url(publicId, { width: 480, height: 480, crop: "fill", format: "webp", quality: "auto:good" })
          .toString(),
      };
      resolved.set(url, entry);
      state[url] = entry;
      continue;
    }

    if (!APPLY) {
      resolved.set(url, { url: `(dry-run) would upload ${url}`, thumbUrl: "" });
      wouldUpload += 1;
      continue;
    }

    try {
      const entry = await uploadImage(url, publicId);
      resolved.set(url, entry);
      state[url] = entry;
      uploaded += 1;
      if (uploaded % 25 === 0) {
        saveImageState(state);
        const percent = Math.round(((index + 1) / urls.length) * 100);
        console.log(`  photos: ${index + 1}/${urls.length} (${percent}%) — uploaded ${uploaded}, failed ${failed.length}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failed.push(url);
      console.error(`  ! Photo upload failed (${message}): ${url}`);
    }
  }

  if (APPLY) saveImageState(state);
  return { urls: resolved, uploaded, wouldUpload, failed };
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
  console.log(`Reading ${EXCEL_PATH}...`);
  const allRows = readCatalog();
  console.log(`  Product rows: ${allRows.length}`);

  // First occurrence of a name wins; later duplicates are logged and skipped.
  const byName = new Map<string, CatalogRow>();
  const duplicateNames: string[] = [];
  for (const row of allRows) {
    const key = normalizeName(row.name);
    const existing = byName.get(key);
    if (existing) {
      const conflicting = existing.price !== row.price || existing.imageUrl !== row.imageUrl;
      if (conflicting) duplicateNames.push(`${row.name} (price/image differ)`);
      continue;
    }
    byName.set(key, row);
  }
  const rows = [...byName.values()];
  console.log(`  Unique product names: ${rows.length} (${allRows.length - rows.length} duplicate rows skipped)`);

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected to MongoDB.");

  const categories = await Category.find({}).select("name slug").lean();
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));

  const existingProducts = await Product.find({}).select("name mpn slug tags").lean();
  const existingByName = new Map(existingProducts.map((product) => [normalizeName(product.name), product]));

  const toUpdate = rows.filter((row) => existingByName.has(normalizeName(row.name)));
  const toCreate = rows.filter((row) => !existingByName.has(normalizeName(row.name)));
  console.log(`  Already in database (will be repaired): ${toUpdate.length}`);
  console.log(`  New products to add: ${toCreate.length}`);

  const unmappedCategories = new Map<string, number>();
  for (const row of rows) {
    const slug = categorySlugFor(row);
    if (!categoryBySlug.has(slug)) unmappedCategories.set(slug, (unmappedCategories.get(slug) ?? 0) + 1);
  }
  if (unmappedCategories.size > 0) {
    for (const [slug, count] of unmappedCategories) {
      console.error(`  ! Category "${slug}" not found in the database (${count} products would be skipped).`);
    }
    throw new Error("Category mapping points at leaves that do not exist; fix the maps before importing.");
  }

  // --- Photos ---------------------------------------------------------------
  const neededUrls = [
    ...new Set(
      rows.flatMap((row) => [row.imageUrl, ...row.extraImageUrls]).filter((url) => /^https?:\/\//i.test(url)),
    ),
  ];
  console.log(`\nResolving ${neededUrls.length} unique photos on Cloudinary (${CLOUDINARY_FOLDER})...`);
  const startedAt = Date.now();
  const { urls: imageUrls, uploaded, wouldUpload, failed: failedImages } = await resolveImages(neededUrls);
  const minutes = ((Date.now() - startedAt) / 60000).toFixed(1);
  const reused = neededUrls.length - uploaded - wouldUpload - failedImages.length;
  console.log(
    `  Done in ${minutes} min — ${APPLY ? `uploaded ${uploaded}, reused ${reused}` : `would upload ${wouldUpload}, already hosted ${reused}`}, failed ${failedImages.length}.`,
  );

  // --- Products -------------------------------------------------------------
  const maxSku = (
    await Product.find({ mpn: /^SHS-\d+$/ }).select("mpn").sort({ mpn: -1 }).limit(1).lean()
  )[0]?.mpn;
  let nextSkuNumber = maxSku ? Number(String(maxSku).replace("SHS-", "")) + 1 : 1;
  console.log(`Next SKU: SHS-${String(nextSkuNumber).padStart(4, "0")}`);

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    source: EXCEL_PATH,
    created: [] as Array<{ sku: string; name: string; category: string; price: number | null }>,
    updated: [] as Array<{ sku: string; name: string; category: string; price: number | null; action: string }>,
    skipped: [] as Array<{ name: string; reason: string }>,
    duplicateRowsSkipped: duplicateNames,
    failedImages,
    errors: [] as string[],
    summary: { created: 0, updated: 0, skipped: 0, errors: 0, duplicateRowsSkipped: allRows.length - rows.length },
  };

  let created = 0;
  let updated = 0;
  let skipped = 0;

  const buildDoc = (row: CatalogRow, category: { _id: mongoose.Types.ObjectId; name: string; slug: string }) => {
    const imageEntry = row.imageUrl ? imageUrls.get(row.imageUrl) : undefined;
    const image = imageEntry?.url ?? PLACEHOLDER_IMAGE;

    // Hosted URL -> entry, so every gallery photo keeps its own thumbnail.
    const entryByHostedUrl = new Map<string, ImageEntry>();
    for (const entry of imageUrls.values()) entryByHostedUrl.set(entry.url, entry);

    // Only photos that resolved to a hosted URL make it into the gallery; a
    // failed upload falls back to the shared placeholder instead of leaking a
    // raw nyerekatech.com URL into the storefront.
    const galleryUrls = [row.imageUrl, ...row.extraImageUrls]
      .filter((url) => /^https?:\/\//i.test(url))
      .map((url) => imageUrls.get(url)?.url)
      .filter((url): url is string => Boolean(url))
      .filter((url, index, all) => all.indexOf(url) === index);
    const gallery = galleryUrls.length > 0 ? galleryUrls : [PLACEHOLDER_IMAGE];

    const imagesDoc = gallery.map((url) => ({
      src: url,
      thumbSrc: url === PLACEHOLDER_IMAGE ? null : (entryByHostedUrl.get(url)?.thumbUrl ?? null),
      alt: row.name,
    }));

    const fallbackDescription = `${row.name}. Contact us for the full specifications, current price and availability.`;
    const description = row.description || fallbackDescription;

    const specs = [
      { label: "Retail price (RWF)", value: row.price !== null ? formatNumber(row.price) : "On request" },
      { label: "Stock", value: String(row.stock) },
      { label: "Category", value: category.name },
      ...(row.sourceUrl ? [{ label: "Source page", value: row.sourceUrl }] : []),
      { label: "Source", value: `${SOURCE_LABEL}, ${SOURCE_DATE}` },
    ];

    return {
      description,
      shortDescription: shortDescriptionFor(row.description, row.name),
      detailsIntro: description,
      price: row.price,
      priceMax: null,
      compareAtPrice: row.oldPrice !== null && row.price !== null && row.oldPrice > row.price ? row.oldPrice : null,
      image,
      gallery,
      images: imagesDoc,
      category: category._id,
      specs,
      stock: row.stock,
      status: statusForStock(row.stock),
      lowStockThreshold: 5,
      tags: ["nyereka-catalog", category.slug],
    };
  };

  const total = rows.length;
  for (let index = 0; index < total; index += 1) {
    const row = rows[index];
    const line = index + 1;
    if (line % PROGRESS_EVERY === 0 || line === total) {
      const percent = Math.round((line / total) * 100);
      console.log(`  products: ${line}/${total} (${percent}%) — created ${created}, updated ${updated}, skipped ${skipped}`);
    }

    const categorySlug = categorySlugFor(row);
    const category = categoryBySlug.get(categorySlug);
    if (!category) {
      skipped += 1;
      report.skipped.push({ name: row.name, reason: `Category "${categorySlug}" not found.` });
      continue;
    }

    const shared = buildDoc(row, category);
    const existing = existingByName.get(normalizeName(row.name));

    if (existing) {
      // The transistor catalogue (trans001.docx) already gave this product a
      // detailed spec table, applications and a curated photo; the harvest
      // only improves it with real stock levels, so merge instead of overwrite.
      const existingTags = (existing as { tags?: string[] }).tags ?? [];
      const fromTransCatalog = existingTags.includes("trans-catalog");

      if (fromTransCatalog) {
        const mergeFields = {
          price: shared.price,
          priceMax: shared.priceMax,
          compareAtPrice: shared.compareAtPrice,
          stock: shared.stock,
          status: shared.status,
          lowStockThreshold: shared.lowStockThreshold,
        };
        if (APPLY) {
          try {
            await Product.updateOne({ _id: existing._id }, { $set: mergeFields });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            report.errors.push(`${existing.mpn} ${row.name}: ${message}`);
            console.error(`  ERROR ${existing.mpn} ${row.name}: ${message}`);
            continue;
          }
        }
        updated += 1;
        report.updated.push({
          sku: existing.mpn,
          name: row.name,
          category: category.name,
          price: row.price,
          action: "stock-only merge (trans-catalog)",
        });
        console.log(`  MERGE ${existing.mpn} ${row.name} — stock ${row.stock} (kept catalogue photo, specs and description)`);
        continue;
      }

      if (APPLY) {
        try {
          await Product.updateOne(
            { _id: existing._id },
            { $set: { ...shared, publishStatus: "active" } },
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          report.errors.push(`${existing.mpn} ${row.name}: ${message}`);
          console.error(`  ERROR ${existing.mpn} ${row.name}: ${message}`);
          continue;
        }
      }
      updated += 1;
      report.updated.push({
        sku: existing.mpn,
        name: row.name,
        category: category.name,
        price: row.price,
        action: "full repair (missing data in database)",
      });
      console.log(`  UPDATE ${existing.mpn} ${row.name} [${category.name}] ${row.price !== null ? `RWF ${formatNumber(row.price)}` : "price on request"}`);
      continue;
    }

    const sku = `SHS-${String(nextSkuNumber).padStart(4, "0")}`;
    nextSkuNumber += 1;

    const doc = {
      name: row.name,
      pageTitle: row.name,
      slug: `${slugify(row.name)}-${sku.toLowerCase()}`,
      slugHistory: [],
      publishStatus: "active" as const,
      tags: shared.tags,
      seoTitle: "",
      seoDescription: "",
      noindex: false,
      brand: "",
      gtin: "",
      mpn: sku,
      lowStockThreshold: 5,
      archivedAt: null,
      ...shared,
      badge: null,
      rating: 0,
      reviewCount: 0,
      ratingAverage: 0,
      ratingCount: 0,
      compareAtPrice: shared.compareAtPrice,
      options: { colors: [], sizes: [] },
      variants: [],
      features: [],
      detailBanner: null,
      shippingReturns: "Contact us for shipping and return information.",
      sizeGuide: null,
      relatedProductIds: [],
      cardTitle: null,
      cardSubtitle: null,
      highlights: [],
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
        report.errors.push(`${sku} ${row.name}: ${message}`);
        console.error(`  ERROR ${sku} ${row.name}: ${message}`);
        continue;
      }
    }

    existingByName.set(normalizeName(row.name), { _id: null, mpn: sku } as (typeof existingProducts)[number]);
    created += 1;
    report.created.push({ sku, name: row.name, category: category.name, price: row.price });
  }

  if (APPLY) {
    console.log("\nDatabase verification:");
    console.log(`  Products now: ${await Product.countDocuments()}`);
    console.log(`  Tagged "nyereka-catalog": ${await Product.countDocuments({ tags: "nyereka-catalog" })}`);
  }

  report.summary = { created, updated, skipped, errors: report.errors.length, duplicateRowsSkipped: allRows.length - rows.length };
  console.log("\nImport summary:");
  console.log(`  Created: ${created}`);
  console.log(`  Updated: ${updated}`);
  console.log(`  Skipped: ${skipped}`);
  console.log(`  Duplicate rows skipped: ${allRows.length - rows.length}`);
  console.log(`  Photo failures: ${failedImages.length}`);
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