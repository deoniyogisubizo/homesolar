/**
 * Sources and uploads category images from online sources (Cloudinary-hosted
 * real product photos already downloaded, Wikimedia/Pexels URLs), writes
 * generated-images/image-map.json, then the reseed script assigns them.
 *
 * Usage: node scripts/source-category-images.mjs
 */
import dotenv from "dotenv";
import fs from "node:fs";
import sharp from "sharp";
import { v2 as cloudinary } from "cloudinary";

dotenv.config({ path: ".env.local" });

const CATEGORIES_FOLDER = "solarhome/categories";
const MAP_FILE = "generated-images/image-map.json";

const CLOUDINARY_BASE = "https://res.cloudinary.com/dwhi89imd/image/upload";

const CATEGORY_SOURCES = [
  {
    slug: "integrated-circuits",
    sourceUrl: `${CLOUDINARY_BASE}/v1795685477/solarhome/products/SHS-0005-front.jpg`,
    name: "Integrated Circuits",
  },
  {
    slug: "logic-ics",
    sourceUrl: `${CLOUDINARY_BASE}/v1795685481/solarhome/products/SHS-0106-front.jpg`,
    name: "Logic ICs",
  },
  {
    slug: "mosfets",
    sourceUrl: `${CLOUDINARY_BASE}/v1795685487/solarhome/products/SHS-0158-front.jpg`,
    name: "MOSFETs",
  },
  {
    slug: "resistors",
    sourceUrl: "https://commons.wikimedia.org/wiki/Special:FilePath/10K%20Resistor%201480820.jpg",
    name: "Resistors",
  },
  {
    slug: "accessories",
    sourceUrl: "https://images.pexels.com/photos/4480531/pexels-photo-4480531.jpeg?auto=compress&cs=tinysrgb&w=560",
    name: "Accessories",
  },
];

async function processAndUpload(sourceUrl, folder, publicId) {
  const res = await fetch(sourceUrl, { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) homesolar/1.0" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${sourceUrl}`);
  const buf = Buffer.from(await res.arrayBuffer());
  let pipeline = sharp(buf);
  const meta = await pipeline.metadata();
  let img = meta.hasAlpha ? pipeline.flatten({ background: "#ffffff" }) : pipeline;
  const longest = Math.max(meta.width ?? 1600, meta.height ?? 1600);
  const resized = longest < 1600 ? img.resize({ fit: "inside", height: 1600, width: 1600 }) : img;
  const processed = await resized.jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  const uploadResult = await cloudinary.uploader.upload(`data:image/jpeg;base64,${processed.toString("base64")}`, {
    folder,
    public_id: publicId,
    resource_type: "image",
    overwrite: true,
    invalidate: true,
    quality: "auto:best",
  });
  const thumbUrl = cloudinary.url(uploadResult.public_id, { width: 480, height: 480, crop: "fill", format: "webp", quality: "auto:good" });
  return {
    url: uploadResult.secure_url,
    thumbUrl,
    publicId: uploadResult.public_id,
    width: uploadResult.width,
    height: uploadResult.height,
    bytes: uploadResult.bytes,
  };
}

async function main() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) throw new Error("Missing Cloudinary credentials in .env.local");
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });

  const categoryMap = {};
  for (const category of CATEGORY_SOURCES) {
    try {
      const stored = await processAndUpload(category.sourceUrl, CATEGORIES_FOLDER, `categories/${category.slug}`);
      categoryMap[category.slug] = { name: category.name, ...stored, image: stored.url };
      console.log(`OK category ${category.slug}: ${stored.url}`);
    } catch (e) {
      console.log(`FAIL category ${category.slug}: ${e instanceof Error ? e.message : e}`);
    }
  }

  const existing = fs.existsSync(MAP_FILE) ? JSON.parse(fs.readFileSync(MAP_FILE, "utf8")) : {};
  const mergedCategories = { ...(existing.categories ?? {}), ...categoryMap };
  const productMap = existing.products ?? {};

  fs.writeFileSync(MAP_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), products: productMap, categories: mergedCategories }, null, 2));
  console.log(`Wrote ${MAP_FILE}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
