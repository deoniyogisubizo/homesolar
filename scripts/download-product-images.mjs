/**
 * Downloads online product images for the catalog, processes them to HD with
 * white background, and uploads to Cloudinary. Writes generated-images/image-map.json.
 *
 * Sources are verified online (live HTTP 200) product photos for known SKUs.
 * Usage: node scripts/download-product-images.mjs
 */
import dotenv from "dotenv";
import fs from "node:fs";
import sharp from "sharp";
import { v2 as cloudinary } from "cloudinary";

dotenv.config({ path: ".env.local" });

const PRODUCTS_FOLDER = "solarhome/products";
const CATEGORIES_FOLDER = "solarhome/categories";
const MAP_FILE = "generated-images/image-map.json";

/** Verified-live online source images: sku -> image url */
const SOURCES = {
  "SHS-0005": "https://i.ebayimg.com/images/g/-u0AAOSw1QlghouA/s-l1200.jpg",
  "SHS-0007": "https://botland.store/img/art/inne/25084_2.jpg",
  "SHS-0106": "https://cdn.awsli.com.br/2500x2500/2735/2735977/produto/264433209/dd0b3741-58f9-4dac-8e0f-16bea2d7e5fe-gk0m71onn5.jpg",
  "SHS-0158": "https://media.rs-online.com/F5410008-01.jpg",
};

const CATEGORY_SOURCES = [
  { slug: "solar-panels", url: "https://images.pexels.com/photos/37083400/pexels-photo-37083400.jpeg?auto=compress&cs=tinysrgb&w=892" },
  { slug: "inverters", url: "https://images.pexels.com/photos/33751638/pexels-photo-33751638.jpeg?auto=compress&cs=tinysrgb&w=856" },
  { slug: "batteries", url: "https://images.pexels.com/photos/9800025/pexels-photo-9800025.jpeg?auto=compress&cs=tinysrgb&w=864" },
];

async function processAndUpload(buf, folder, publicId) {
  let pipeline = sharp(buf);
  const meta = await pipeline.metadata();
  let img = meta.hasAlpha ? pipeline.flatten({ background: "#ffffff" }) : pipeline;
  const width = meta.width ?? 1600;
  const height = meta.height ?? 1600;
  const longest = Math.max(width, height);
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

  const productMap = {};
  const categoryMap = {};

  for (const [sku, url] of Object.entries(SOURCES)) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const stored = await processAndUpload(buf, PRODUCTS_FOLDER, `${sku}-front`);
      productMap[sku] = {
        images: [{ key: "front", ...stored, alt: `${sku} product photo from online source` }],
      };
      console.log(`OK ${sku}: ${stored.url} (${stored.width}x${stored.height}, ${stored.bytes} bytes)`);
    } catch (e) {
      console.log(`FAIL ${sku}: ${e instanceof Error ? e.message : e}`);
    }
  }

  for (const category of CATEGORY_SOURCES) {
    try {
      const res = await fetch(category.url, { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) homesolar/1.0" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const stored = await processAndUpload(buf, CATEGORIES_FOLDER, `categories/${category.slug}`);
      categoryMap[category.slug] = { name: category.slug, ...stored, image: stored.url };
      console.log(`OK category ${category.slug}: ${stored.url}`);
    } catch (e) {
      console.log(`FAIL category ${category.slug}: ${e instanceof Error ? e.message : e}`);
    }
  }

  fs.writeFileSync(MAP_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), products: productMap, categories: categoryMap }, null, 2));
  console.log(`Wrote ${MAP_FILE}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
