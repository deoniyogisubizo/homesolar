/**
 * Uploads the real product photos extracted from dataset/DEEEEE01.docx to
 * Cloudinary and writes generated-images/image-map.json, the same shape
 * scripts/import-excel-inventory.ts consumes.
 *
 * Usage: node scripts/upload-docx-images.mjs [--yes]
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
const STAGING = path.join(GEN_DIR, "docx-staging.json");
const MAP_FILE = path.join(GEN_DIR, "image-map.json");
const PRODUCTS_FOLDER = "solarhome/products";

const staging = JSON.parse(fs.readFileSync(STAGING, "utf8"));

/** Every extension the extractor may have written for a given SKU. */
function resolveFile(sku) {
  const base = path.join(GEN_DIR, "products", sku);
  for (const ext of [".jpg", ".jpeg", ".png", ".jfif", ".webp", ".gif"]) {
    if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile) return base + ext;
  }
  return null;
}

async function uploadOne(filePath, publicId) {
  const result = await cloudinary.uploader.upload(filePath, {
    folder: PRODUCTS_FOLDER,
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
  return { url: result.secure_url, thumbUrl, publicId: result.public_id };
}

async function main() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Missing Cloudinary credentials in .env.local");
  }
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });

  const jobs = [];
  for (const p of staging) {
    if (!p.images?.length) continue;
    const file = resolveFile(p.sku);
    if (file) jobs.push({ sku: p.sku, name: p.name, file });
  }

  const noPhoto = staging.filter((p) => !p.images?.length).length;
  console.log(`Products: ${staging.length} | with a photo to upload: ${jobs.length} | no photo in the .docx: ${noPhoto}`);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => {
    if (jobs.length < 3 || process.argv.includes("--yes")) {
      resolve("y");
    } else {
      rl.question(`Upload ${jobs.length} photos to Cloudinary folder ${PRODUCTS_FOLDER}? (y/N) `, (a) => {
        rl.close();
        resolve(a.trim().toLowerCase());
      });
    }
  });
  if (answer !== "y" && answer !== "yes") {
    console.log("Aborted.");
    return;
  }

  const productMap = {};
  const categoryMap = {};
  let uploaded = 0;
  let failed = 0;

  // small pool keeps Cloudinary happy without hammering it
  const CONCURRENCY = 4;
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          const stored = await uploadOne(job.file, job.sku.toLowerCase());
          const entry = (productMap[job.sku] ??= { images: [] });
          entry.images.push({
            key: "front",
            alt: job.name,
            url: stored.url,
            thumbUrl: stored.thumbUrl,
            publicId: stored.publicId,
          });
          uploaded += 1;
          process.stdout.write(`  [${uploaded}/${jobs.length}] ${job.sku} ${job.name.slice(0, 42)}\r`);
          break;
        } catch (error) {
          if (attempt === 3) {
            failed += 1;
            console.error(`\n  ! ${job.sku} failed: ${error instanceof Error ? error.message : error}`);
          } else {
            await new Promise((r) => setTimeout(r, 800 * attempt));
          }
        }
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  fs.mkdirSync(GEN_DIR, { recursive: true });
  fs.writeFileSync(MAP_FILE, JSON.stringify({ products: productMap, categories: categoryMap }, null, 2));
  console.log(`\nUploaded: ${uploaded} | failed: ${failed}`);
  console.log(`Wrote ${MAP_FILE} (${Object.keys(productMap).length} products mapped)`);
}

main().catch((error) => {
  console.error("Upload failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});