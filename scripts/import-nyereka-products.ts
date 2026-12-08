/**
 * Additive import for the Nyereka Tech partial catalogue.
 *
 * Unlike `import-excel-inventory.ts`, this script NEVER clears the database:
 * it only inserts products that are not already present (matched by name).
 * Products whose price could not be captured are stored with `price: null`
 * so the storefront can show "Price on request" until a real price is entered.
 * Products without photos are stored with an empty image/gallery, which every
 * storefront surface resolves to the shared "image coming soon" tile.
 *
 * Usage:
 *   npm exec tsx scripts/import-nyereka-products.ts
 *   DRY_RUN=1 npm exec tsx scripts/import-nyereka-products.ts
 */
import dotenv from "dotenv";
import fs from "node:fs";
import mongoose from "mongoose";
import XLSX from "xlsx";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";

dotenv.config({ path: ".env.local" });

const EXCEL_PATH = "dataset/data/nyereka_tech_products_partial.xlsx";
const DRY_RUN = process.env.DRY_RUN === "1";
/** Current catalogue convention for items whose stock count was not supplied. */
const DEFAULT_STOCK = 10;

type CategorySlug = "sensors-modules" | "microcontrollers-boards" | "capacitors" | "resistors";

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

function isMissing(value: string): boolean {
  return !value || /^not captured$/i.test(value);
}

function cleanProductName(raw: string): string {
  return raw
    .replace(/\s*\.\.\.\s*\(name cut off in source\)/i, "")
    .replace(/\s*\(name cut off in source\)/i, "")
    .replace(/(\d)kResistor\b/gi, "$1k Resistor")
    .replace(/-Watt\b/gi, " Watt")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^RS485 Soil Moisture$/i, "RS485 Soil Moisture Sensor");
}

function parsePrice(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && /^not captured$/i.test(value.trim())) return null;
  const num = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function categorySlugFor(raw: string): CategorySlug {
  const root = raw.split("—")[0].trim().toLowerCase();
  if (root.startsWith("iot modules")) return "microcontrollers-boards";
  if (root.startsWith("capacitors")) return "capacitors";
  if (root.startsWith("resistors")) return "resistors";
  return "sensors-modules";
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90)
    .replace(/-$/g, "");
}

/** Turns the Excel's semicolon-separated specification text into tidy rows. */
function parseSpecs(specText: string): Array<{ label: string; value: string }> {
  if (isMissing(specText)) return [];

  const chunks = specText
    .split(/\s*;\s*/)
    .map((chunk) => chunk.replace(/^[-•]\s*/, "").trim())
    .filter(Boolean);

  const specs: Array<{ label: string; value: string }> = [];
  const labelCounts = new Map<string, number>();

  for (const chunk of chunks) {
    let label = "";
    let value = chunk;

    // "D0 = digital output", "Package: 1 sensor"
    const delimited = chunk.match(/^([A-Za-z][A-Za-z0-9 /()+.\-°µ_]{1,48}?)\s*(?:=|:)\s*(.+)$/);
    // "Replaceable battery (about 1 year)"
    const parenthetical = chunk.match(/^([A-Za-z][A-Za-z0-9 /()+.\-°µ_]{1,48}?)\s+\((.+)\)$/);
    // "Cable length 20 cm", "VCC 5 V or 3.3 V", "response < 1 s"
    const measured = chunk.match(
      /^([A-Za-z][A-Za-z0-9 /()+.\-°µ_]{1,48}?)\s+((?:less than|<|>|approx(?:imately)?|about|up to|over|[-+]?\d).*)$/i,
    );

    if (delimited) {
      label = delimited[1];
      value = delimited[2];
    } else if (parenthetical) {
      label = parenthetical[1];
      value = parenthetical[2];
    } else if (measured) {
      label = measured[1].replace(/\s+(about|approx|approximately|up to|less than|over)$/i, "").trim();
      value = measured[2];
    }

    label = (label || "Specification").replace(/[(\s]+$/g, "").replace(/\s+/g, " ").trim();
    if (!label) label = "Specification";
    label = label.charAt(0).toUpperCase() + label.slice(1);

    const seen = labelCounts.get(label) ?? 0;
    labelCounts.set(label, seen + 1);
    if (seen > 0) label = `${label} ${seen + 1}`;

    specs.push({ label, value: value.trim() });
  }

  return specs;
}

function shortDescriptionFor(name: string, description: string, specText: string): string {
  const source = !isMissing(description) ? description : !isMissing(specText) ? specText : name;
  const firstSentence = source.split(/(?<=[.!?])\s+/)[0] ?? source;
  if (firstSentence.length <= 200) return firstSentence;
  const cut = firstSentence.slice(0, 200);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function descriptionFor(name: string, description: string, specText: string): string {
  if (!isMissing(description)) return description;
  if (!isMissing(specText)) return `${name}.\n\n${specText}.`;
  return `${name} is available in our electronics catalogue. Contact us for the full specifications, current price and availability.`;
}

function tagsFor(name: string, categorySlug: string): string[] {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9+./-]+/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[-./]+|[-./]+$/g, ""))
    .filter((word) => word.length >= 3 && !/^\d+$/.test(word));

  return Array.from(new Set([categorySlug, ...words])).slice(0, 12);
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");
  if (!fs.existsSync(EXCEL_PATH)) throw new Error(`Excel file not found: ${EXCEL_PATH}`);

  console.log(`${DRY_RUN ? "[DRY RUN] " : ""}Connecting to MongoDB...`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log(`Connected. Existing products: ${await Product.countDocuments()}`);

  const workbook = XLSX.readFile(EXCEL_PATH);
  const sheet = workbook.Sheets["Products"];
  if (!sheet) throw new Error('Excel sheet "Products" not found');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
  const dataRows = rows.slice(1).filter((row) => cleanText(row[0]));
  console.log(`Read ${dataRows.length} product rows from ${EXCEL_PATH}`);

  const categories = await Category.find({
    slug: { $in: ["sensors-modules", "microcontrollers-boards", "capacitors", "resistors"] },
  })
    .select("_id name slug")
    .lean();
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));

  const existingProducts = await Product.find().select("name slug").lean();
  const existingNames = new Set(existingProducts.map((product) => product.name.toLowerCase().trim()));
  const usedSlugs = new Set(existingProducts.map((product) => product.slug));

  let created = 0;
  let skipped = 0;
  const report: string[] = [];

  for (let index = 0; index < dataRows.length; index += 1) {
    const row = dataRows[index];
    const line = index + 2;
    const name = cleanProductName(cleanText(row[0]));
    const price = parsePrice(row[1]);
    const specText = isMissing(cleanText(row[2])) ? "" : cleanText(row[2]);
    const categoryText = cleanText(row[3]);
    const excelDescription = isMissing(cleanText(row[4])) ? "" : cleanText(row[4]);

    if (!name) {
      report.push(`Line ${line}: skipped — empty name`);
      skipped += 1;
      continue;
    }

    if (existingNames.has(name.toLowerCase())) {
      report.push(`Line ${line}: skipped — already in catalog: ${name}`);
      skipped += 1;
      continue;
    }

    const categorySlug = categorySlugFor(categoryText);
    const category = categoryBySlug.get(categorySlug);
    if (!category) {
      report.push(`Line ${line}: skipped — category "${categorySlug}" not found`);
      skipped += 1;
      continue;
    }

    let slug = slugify(name);
    if (!slug) {
      slug = `nyereka-product-${line}`;
    }
    if (usedSlugs.has(slug)) {
      let suffix = 2;
      while (usedSlugs.has(`${slug}-${suffix}`)) suffix += 1;
      slug = `${slug}-${suffix}`;
    }
    usedSlugs.add(slug);

    const specs = parseSpecs(specText);
    const description = descriptionFor(name, excelDescription, specText);
    const shortDescription = shortDescriptionFor(name, excelDescription, specText);
    const status = DEFAULT_STOCK <= 0 ? "out_of_stock" : DEFAULT_STOCK <= 5 ? "low_stock" : "in_stock";

    report.push(
      `Line ${line}: ${DRY_RUN ? "would add" : "adding"} ${name} — ${categorySlug} — ${
        price == null ? "price null (on request)" : `RWF ${price.toLocaleString("en-US")}`
      } — ${specs.length} specs — no image`,
    );

    if (DRY_RUN) {
      created += 1;
      continue;
    }

    await Product.create({
      name,
      pageTitle: name,
      slug,
      slugHistory: [],
      publishStatus: "active",
      tags: tagsFor(name, categorySlug),
      seoTitle: name,
      seoDescription: shortDescription,
      noindex: false,
      brand: "",
      gtin: "",
      mpn: "",
      lowStockThreshold: 5,
      archivedAt: null,
      description,
      shortDescription,
      price,
      priceMax: null,
      // No photo yet: the storefront falls back to the shared coming-soon tile.
      image: "",
      gallery: [],
      category: category._id,
      badge: null,
      rating: 0,
      reviewCount: 0,
      ratingAverage: 0,
      ratingCount: 0,
      stock: DEFAULT_STOCK,
      status,
      compareAtPrice: null,
      images: [],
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
      highlights: [],
      featuredOrder: null,
      bestSellerOrder: null,
      campaignIds: [],
    });

    existingNames.add(name.toLowerCase());
    created += 1;
  }

  console.log("\n=== IMPORT REPORT ===");
  report.forEach((entry) => console.log(`  ${entry}`));

  console.log("\n=== SUMMARY ===");
  console.log(`  ${DRY_RUN ? "Would create" : "Created"}: ${created}`);
  console.log(`  Skipped: ${skipped}`);
  console.log(`  Existing products before: ${existingProducts.length}`);
  console.log(`  Products now: ${DRY_RUN ? `${existingProducts.length} (unchanged)` : await Product.countDocuments()}`);

  await mongoose.disconnect();
  console.log("\nDone.");
}

main().catch(async (error) => {
  console.error("Import failed:", error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
