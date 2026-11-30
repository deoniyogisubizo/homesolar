/**
 * Uploads every generated image (generated-images/products/* and
 * generated-images/categories/*) to Cloudinary and writes
 * generated-images/image-map.json mapping SKU -> URLs, consumed by the
 * reseed import script.
 *
 * Usage: node scripts/upload-generated-images.mjs
 * Requires CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET
 * in .env.local.
 */
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { v2 as cloudinary } from "cloudinary";

dotenv.config({ path: ".env.local" });

const GEN_DIR = "generated-images";
const MANIFEST = path.join(GEN_DIR, "manifest.json");
const MAP_FILE = path.join(GEN_DIR, "image-map.json");
const PRODUCTS_FOLDER = "solarhome/products";
const CATEGORIES_FOLDER = "solarhome/categories";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Find the real file for a manifest entry (extension may differ from .png). */
function resolveFile(dir, baseName) {
  const target = path.join(GEN_DIR, dir, baseName);
  const candidates = [target, `${target}.png`, `${target}.jpg`, `${target}.jpeg`, `${target}.webp`, `${target}.gif`];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

async function uploadOne(filePath, folder, publicId) {
  const result = await cloudinary.uploader.upload(filePath, {
    folder,
    public_id: publicId,
    resource_type: "image",
    overwrite: true,
    invalidate: true,
    quality: "auto:best",
  });
  const thumbUrl = cloudinary.url(result.public_id, {
    width: 480,
    height: 480,
    crop: "fill",
    format: "webp",
    quality: "auto:good",
  });
  return {
    url: result.secure_url,
    thumbUrl,
    publicId: result.public_id,
    width: result.width,
    height: result.height,
    bytes: result.bytes,
  };
}

async function main() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Missing Cloudinary credentials in .env.local");
  }
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });

  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const productMap = {};
  const categoryMap = {};

  const jobs = [];
  for (const product of manifest.products) {
    for (const variant of product.images) {
      jobs.push({
        kind: "product",
        sku: product.sku,
        key: variant.key,
        alt: variant.alt,
        file: resolveFile("products", variant.file.replace(/^products\//, "").replace(/\.[^.]+$/, "")),
        folder: PRODUCTS_FOLDER,
        publicId: `${product.sku.toLowerCase()}-${variant.key}`,
      });
    }
  }
  for (const category of manifest.categories) {
    jobs.push({
      kind: "category",
      slug: category.slug,
      name: category.name,
      file: resolveFile("categories", category.file.replace(/^categories\//, "").replace(/\.[^.]+$/, "")),
      folder: CATEGORIES_FOLDER,
      publicId: category.slug,
    });
  }

  const ready = jobs.filter((job) => job.file);
  const missing = jobs.filter((job) => !job.file);
  console.log(`Total jobs: ${jobs.length} | files present: ${ready.length} | missing: ${missing.length}`);
  if (missing.length) {
    console.log("Missing files (will be skipped):");
    missing.forEach((job) => console.log(`  - ${job.kind} ${job.sku ?? job.slug} ${job.key ?? ""} ${job.file ?? "<no file>"}`));
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => {
    if (ready.length < 3 || process.argv.includes("--yes")) resolve("y");
    else rl.question(`Upload ${ready.length} images to Cloudinary folders ${PRODUCTS_FOLDER} / ${CATEGORIES_FOLDER}? (y/N) `, (a) => { rl.close(); resolve(a.trim().toLowerCase()); });
  });
  if (answer !== "y" && answer !== "yes") {
    console.log("Aborted.");
    return;
  }

  let uploaded = 0;
  let failed = 0;
  for (const job of ready) {
    const label = job.kind === "product" ? `${job.sku} ${job.key}` : `category ${job.slug}`;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const stored = await uploadOne(job.file, job.folder, job.publicId);
        if (job.kind === "product") {
          const entry = (productMap[job.sku] ??= { images: [] });
          entry.images.push({ key: job.key, alt: job.alt, ...stored });
          entry.images.sort((a, b) => a.key.localeCompare(b.key));
        } else {
          categoryMap[job.slug] = { name: job.name, ...stored };
        }
        uploaded += 1;
        if (uploaded % 25 === 0) console.log(`  uploaded ${uploaded}/${ready.length}...`);
        break;
      } catch (error) {
        if (attempt === 3) {
          failed += 1;
          console.error(`FAILED ${label}: ${error instanceof Error ? error.message : error}`);
        } else {
          await sleep(2000 * attempt);
        }
      }
    }
  }

  const imageMap = {
    generatedAt: new Date().toISOString(),
    products: productMap,
    categories: categoryMap,
  };
  fs.writeFileSync(MAP_FILE, JSON.stringify(imageMap, null, 2));
  console.log(`\nUploaded: ${uploaded} | Failed: ${failed}`);
  console.log(`Wrote ${MAP_FILE}`);
}

main().catch((error) => {
  console.error("Upload failed:", error);
  process.exit(1);
});