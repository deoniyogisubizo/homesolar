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
 * Imports the new product catalog from dataset/new/new to add .docx
 * 24 products with specs and embedded images
 * No prices in document - imported as drafts with null price
 *
 * Run with: npx tsx scripts/import-new-docx.ts [--dry-run] [--force]
 */

const DOCX = "dataset/new/new to add .docx";
const PLACEHOLDER_IMAGE = PRODUCT_PLACEHOLDER_IMAGE;
const SOURCE_DATE = "08/12/2026";
const APPLY = process.argv.includes("--force");
const DRY_RUN = !APPLY;
const REPORT_PATH = DRY_RUN
  ? "/tmp/opencode/new-docx-import-report-dry-run.json"
  : "/tmp/opencode/new-docx-import-report.json";
const CLOUDINARY_FOLDER = "solarhome/new-catalog";

type ParsedProduct = {
  name: string;
  description: string;
  specs: Array<{ label: string; value: string }>;
  applications: string[];
  imageFiles: string[];
};

function clean(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function detectImageMime(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  throw new Error("Unsupported image type in docx media.");
}

/**
 * Parse the DOCX file using simple regex for tables
 */
function parseDocx(): { products: ParsedProduct[]; mediaDir: string } {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "new-catalog-"));
  const mediaDir = path.join(workDir, "word", "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  execFileSync("unzip", ["-o", "-q", DOCX, "-d", workDir]);

  const docPath = path.join(workDir, "word", "document.xml");
  const relsPath = path.join(workDir, "word", "_rels", "document.xml.rels");
  const doc = fs.readFileSync(docPath, "utf8");
  const rels = fs.readFileSync(relsPath, "utf8");

  const relMap = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(match[1], match[2]);
  }

  function extractText(xml: string): string {
    return clean([...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join(""));
  }

  function parseSpecTable(xml: string): Array<{ label: string; value: string }> {
    const specs: Array<{ label: string; value: string }> = [];
    const rows = xml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) ?? [];
    for (const row of rows) {
      const cells = row.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) ?? [];
      if (cells.length >= 2) {
        const label = extractText(cells[0]);
        const value = extractText(cells[1]);
        if (label && value && label.toLowerCase() !== "parameter" && label.toLowerCase() !== "specification") {
          specs.push({ label, value });
        }
      }
    }
    return specs;
  }

  // 1. Get all tables using simple regex
  const tableXmls = doc.match(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g) ?? [];
  console.log(`Found ${tableXmls.length} tables in document`);

  // 2. Identify spec tables (skip first catalog table)
  const specTables: string[] = [];
  for (let i = 1; i < tableXmls.length; i++) {
    const t = tableXmls[i];
    const rows = t.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) ?? [];
    if (rows.length > 0) {
      const firstRow = rows[0];
      const cells = firstRow.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) ?? [];
      const firstRowTexts = cells.map(c => extractText(c));
      if (firstRowTexts.some(t => t.toLowerCase() === "parameter" || t.toLowerCase() === "specification")) {
        specTables.push(t);
      }
    }
  }
  console.log(`Found ${specTables.length} spec tables`);

  // Product names in document order (from our analysis)
  const knownProducts = [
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
    // "0.33Ω 5W Wirewound Power Resistor" - no spec table found, skip for now
  ];

  // Image mapping from document analysis (paragraph index -> images)
  const imageMap: Record<number, string[]> = {
    0: ["image1.jfif", "image2.jfif"],     // CRG60T60AK3HD
    1: ["image3.jfif"],                    // FMH23N50E
    2: ["image4.jfif", "image5.jfif"],     // IRFP064NPBF
    3: ["image6.jfif"],                    // TOP256YN
    4: ["image7.jfif"],                    // IRF3710PbF
    5: ["image8.jfif"],                    // TDA2030
    6: ["image9.jfif"],                    // TDA2050
    7: ["image10.jfif"],                   // JRC4558 DIP
    8: ["image11.jfif", "image12.jfif"],   // JRC4558 SMD
    9: ["image13.jfif"],                   // JRC4580 DIP
    10: ["image14.jfif"],                  // JRC4580 SMD
    11: ["image15.jfif"],                  // JRC4560 DIP
    12: ["image16.jfif"],                  // JRC4560 SMD
    13: ["image17.jfif"],                  // TL494CN
    14: ["image18.jfif"],                  // LA78040B
    15: ["image19.jfif", "image20.jfif"],  // 2SA1943
    16: ["image21.jfif", "image22.jfif"],  // 2SC5200
    17: ["image23.jfif"],                  // TIP42C
    18: ["image24.jfif"],                  // TIP41C
    19: ["image25.jfif"],                  // L7815
    20: ["image26.jfif"],                  // L7915
    21: ["image27.jfif"],                  // LM2596S-5.0
    22: ["image28.jfif"],                  // TIP132
    23: ["image29.jfif"],                  // NTC 10D-20
  };

  // Match spec tables with product names by order
  const products: ParsedProduct[] = [];

  for (let i = 0; i < specTables.length && i < knownProducts.length; i++) {
    const tableXml = specTables[i];
    const name = knownProducts[i];
    const specs = parseSpecTable(tableXml);
    const imageFiles = imageMap[i] || [];

    // Build description from specs
    const descParts: string[] = [];
    const apps: string[] = [];
    for (const spec of specs) {
      const l = spec.label.toLowerCase();
      if (l.includes("application") || l.includes("description")) {
        if (!descParts.includes(spec.value)) descParts.push(spec.value);
      } else if (l.includes("note") || l.includes("technical")) {
        if (!descParts.includes(spec.value)) descParts.push(spec.value);
      } else if (l.includes("application") && !l.includes("parameter")) {
        apps.push(spec.value);
      }
    }

    const description = descParts.join("\n\n") || 
      `${name}. ${specs.slice(0, 3).map(s => `${s.label}: ${s.value}`).join(" · ")}`;

    products.push({
      name,
      description,
      specs,
      applications: apps,
      imageFiles,
    });

    console.log(`  ${i + 1}. ${name} (${specs.length} specs, ${imageFiles.length} images)`);
  }

  return { products, mediaDir };
}

/**
 * Upload image to Cloudinary
 */
async function uploadImage(mediaDir: string, mediaFile: string): Promise<{ url: string; thumbUrl: string }> {
  const buffer = fs.readFileSync(path.join(mediaDir, mediaFile));
  const mimeType = detectImageMime(buffer);
  const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
  const publicId = `new-${path.parse(mediaFile).name}`;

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
 * Assign category based on product name/specs
 */
function assignCategory(name: string, specs: Array<{ label: string; value: string }>): { superCategory: string; leafCategory: string } {
  const n = name.toLowerCase();
  const specText = specs.map(s => `${s.label} ${s.value}`).join(" ").toLowerCase();
  const allText = `${n} ${specText}`;

  // Solar system
  if (/igbt|600v.*60a|field.stop|fs.igbt/.test(allText)) return { superCategory: "solar-system", leafCategory: "solar-inverters" };
  if (/mosfet.*500v|mosfet.*55v|mosfet.*100v|power.mosfet|irfp|irf3710/.test(allText)) return { superCategory: "electronics", leafCategory: "transistors" };
  if (/top256|switching.power.supply|off.line/.test(allText)) return { superCategory: "electronics", leafCategory: "tools-equipment" };
  if (/audio.amplifier|tda2030|tda2050/.test(allText)) return { superCategory: "electronics", leafCategory: "audio" };
  if (/operational.amplifier|dual.op.amp|jrc4558|jrc4580|jrc4560|tl494/.test(allText)) return { superCategory: "electronics", leafCategory: "sensors-modules" };
  if (/pwm.controller/.test(allText)) return { superCategory: "electronics", leafCategory: "sensors-modules" };
  if (/vertical.deflection|la78040/.test(allText)) return { superCategory: "electronics", leafCategory: "displays" };
  if (/power.transistor|2sa1943|2sc5200|tip42|tip41|tip132|darlington/.test(allText)) return { superCategory: "electronics", leafCategory: "transistors" };
  if (/voltage.regulator|l7815|l7915|lm2596/.test(allText)) return { superCategory: "electronics", leafCategory: "sensors-modules" };
  if (/thermistor|ntc.10d/.test(allText)) return { superCategory: "electronics", leafCategory: "sensors-modules" };
  if (/power.resistor|wirewound/.test(allText)) return { superCategory: "electronics", leafCategory: "accessories" };

  return { superCategory: "electronics", leafCategory: "sensors-modules" };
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

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected to MongoDB Atlas.");

  // Get categories
  const categories = await Category.find({}).select("name slug parent").lean();
  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));

  // Upload unique images
  const needed = new Set(products.flatMap(p => p.imageFiles));
  console.log(`\nUploading ${needed.size} embedded photos to Cloudinary...`);
  const imageUrls = new Map<string, { url: string; thumbUrl: string }>();
  let uploaded = 0;
  for (const mediaFile of needed) {
    if (APPLY) {
      const result = await uploadImage(mediaDir, mediaFile);
      imageUrls.set(mediaFile, result);
      uploaded += 1;
      console.log(`  [${uploaded}/${needed.size}] ${mediaFile} -> ${result.url}`);
    } else {
      imageUrls.set(mediaFile, { url: `(dry-run) ${CLOUDINARY_FOLDER}/new-${path.parse(mediaFile).name}`, thumbUrl: "" });
    }
  }
  console.log(`  Uploaded ${uploaded} photos.`);

  // Check existing products - we'll update them to active status
  const existingProducts = await Product.find({}).select("name mpn slug").lean();
  const existingByName = new Map(existingProducts.map(p => [p.name.toLowerCase(), p]));

  // Generate SKUs
  const maxSku = (
    await Product.find({ mpn: /^SHS-\d+$/ }).select("mpn").sort({ mpn: -1 }).limit(1).lean()
  )[0]?.mpn;
  let nextSkuNumber = maxSku ? Number(String(maxSku).replace("SHS-", "")) + 1 : 1;

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    created: [] as Array<{ sku: string; name: string; category: string; price: number; image: string }>,
    skipped: [] as Array<{ name: string; reason: string }>,
    errors: [] as string[],
    summary: { created: 0, skipped: 0, errors: 0 },
  };

  let created = 0;
  let skipped = 0;

  for (const product of products) {
    const categoryInfo = assignCategory(product.name, product.specs);
    const leafCategory = categoryBySlug.get(categoryInfo.leafCategory);

    const existing = existingByName.get(product.name.toLowerCase());
    if (existing) {
      // Update existing product to active with price 0
      if (APPLY) {
        try {
          await Product.updateOne(
            { _id: existing._id },
            { $set: { publishStatus: "active", price: 0, priceMax: null } }
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          report.errors.push(`${existing.mpn} ${product.name}: ${message}`);
          console.error(`  ERROR ${existing.mpn} ${product.name}: ${message}`);
          continue;
        }
      }
      created += 1;
      report.created.push({
        sku: existing.mpn,
        name: product.name,
        category: leafCategory?.name || "Unknown",
        price: 0,
        image: existing.image,
      });
      console.log(`  UPDATE ${existing.mpn} ${product.name} [${leafCategory?.name || "Unknown"}] -> active, price: 0`);
      continue;
    }

    if (!leafCategory) {
      skipped += 1;
      report.skipped.push({ name: product.name, reason: `Leaf category "${categoryInfo.leafCategory}" not found.` });
      continue;
    }

    if (!leafCategory) {
      skipped += 1;
      report.skipped.push({ name: product.name, reason: `Leaf category "${categoryInfo.leafCategory}" not found.` });
      continue;
    }

    // No price in document - import as draft with null price
    const mediaFile = product.imageFiles[0];
    const image = (mediaFile && imageUrls.get(mediaFile)?.url) || PLACEHOLDER_IMAGE;
    const thumbUrl = mediaFile ? imageUrls.get(mediaFile)?.thumbUrl ?? null : null;
    
    const sku = `SHS-${String(nextSkuNumber).padStart(4, "0")}`;
    nextSkuNumber += 1;

    // Build specs for database
    const dbSpecs = [
      ...product.specs.map(s => ({ label: s.label, value: s.value })),
      { label: "Source", value: `New catalog import, ${SOURCE_DATE}` },
    ];

    const description = [
      product.description,
      `Category: ${leafCategory.name}.`,
      "Price not listed in source document — confirm with the shop.",
      `Source: new product catalog (${SOURCE_DATE}).`,
    ].join("\n\n");

    const doc = {
      name: product.name,
      pageTitle: product.name,
      slug: `${slugify(product.name)}-${sku.toLowerCase()}`,
      slugHistory: [],
      publishStatus: "active" as const,
      tags: ["new-catalog", leafCategory.slug],
      seoTitle: "",
      seoDescription: "",
      noindex: false,
      brand: "",
      gtin: "",
      mpn: sku,
      lowStockThreshold: 5,
      archivedAt: null,
      description,
      shortDescription: `${product.name} — ${leafCategory.name}.`.slice(0, 400),
      price: 0,
      priceMax: null,
      image,
      gallery: [image],
      category: leafCategory._id,
      badge: null,
      rating: 0,
      reviewCount: 0,
      ratingAverage: 0,
      ratingCount: 0,
      stock: 0,
      status: "out_of_stock" as const,
      compareAtPrice: null,
      images: [{ src: image, thumbSrc: thumbUrl, alt: product.name }],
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
      specs: dbSpecs,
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
    report.created.push({
      sku,
      name: product.name,
      category: leafCategory.name,
      price: 0,
      image,
    });
    console.log(`  CREATE ${sku} ${product.name} [${leafCategory.name}] price: 0 (draft)${mediaFile ? "" : " (no photo)"}`);
  }

  if (APPLY) {
    const newCatalogCount = await Product.countDocuments({ tags: "new-catalog" });
    console.log("\nDatabase verification:");
    console.log(`  Products tagged new-catalog: ${newCatalogCount}`);
  }

  report.summary = { created, skipped, errors: report.errors.length };
  console.log("\nImport summary:");
  console.log(`  Created: ${created}`);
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