/**
 * Generates the placeholder card/banner images a category is missing.
 *
 * Category documents store local paths (/images/categories/<slug>.jpg and
 * /images/categories/banner-<slug>.jpg); when a file is absent the storefront
 * shows a broken image. This script finds every category whose stored path has
 * no file on disk and renders the shared placeholder artwork for it (same
 * convention as scripts/create-super-categories.ts).
 *
 * Usage:
 *   npm exec tsx scripts/generate-missing-category-images.ts
 */

import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import sharp from "sharp";
import { Category } from "../src/models/Category";

dotenv.config({ path: ".env.local" });

const CATEGORY_IMAGE_DIR = path.join("public", "images", "categories");
const ACCENT = "#0e7490";

async function generateCategoryImages(seed: { name: string; slug: string }): Promise<void> {
  const imageFile = path.join(CATEGORY_IMAGE_DIR, `${seed.slug}.jpg`);
  const bannerFile = path.join(CATEGORY_IMAGE_DIR, `banner-${seed.slug}.jpg`);

  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="#f3f6fa"/>
  <rect x="30" y="30" width="740" height="740" fill="none" stroke="#e9edf3" stroke-width="6" rx="28"/>
  <circle cx="400" cy="330" r="150" fill="${ACCENT}" opacity="0.14"/>
  <circle cx="400" cy="330" r="150" fill="none" stroke="${ACCENT}" stroke-width="14"/>
  <path d="M400 210v240M310 270h180M310 390h180" stroke="${ACCENT}" stroke-width="16" stroke-linecap="round"/>
  <text x="400" y="580" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="56" font-weight="700" fill="#01264e">${escapeXml(seed.name)}</text>
  <text x="400" y="640" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="#5b6b80">Category</text>
</svg>`;

  const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="400" viewBox="0 0 1600 400">
  <rect x="0" y="0" width="18" height="400" fill="${ACCENT}"/>
  <circle cx="200" cy="200" r="90" fill="${ACCENT}" opacity="0.16"/>
  <circle cx="200" cy="200" r="90" fill="none" stroke="${ACCENT}" stroke-width="10"/>
  <path d="M200 150v100M165 175h70M165 225h70" stroke="${ACCENT}" stroke-width="12" stroke-linecap="round"/>
  <text x="360" y="270" font-family="Helvetica, Arial, sans-serif" font-size="72" font-weight="700" fill="#01264e">${escapeXml(seed.name)}</text>
</svg>`;

  fs.mkdirSync(CATEGORY_IMAGE_DIR, { recursive: true });
  if (!fs.existsSync(imageFile)) {
    await sharp(Buffer.from(card)).flatten({ background: "#f3f6fa" }).jpeg({ quality: 88 }).toFile(imageFile);
    console.log(`  + ${path.relative(process.cwd(), imageFile)}`);
  }
  if (!fs.existsSync(bannerFile)) {
    await sharp(Buffer.from(banner)).flatten({ background: "#f3f6fa" }).jpeg({ quality: 88 }).toFile(bannerFile);
    console.log(`  + ${path.relative(process.cwd(), bannerFile)}`);
  }
}

function escapeXml(value: string): string {
  return value.split("&").join(String.fromCharCode(38) + "amp;");
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  const categories = await Category.find({}).select("name slug image bannerImage").lean();
  console.log(`Checking ${categories.length} categories for missing artwork...`);

  let created = 0;
  for (const category of categories) {
    const missing: string[] = [];
    for (const field of ["image", "bannerImage"] as const) {
      const value = category[field];
      if (typeof value === "string" && value.startsWith("/images/") && !fs.existsSync(path.join("public", value))) {
        missing.push(value);
      }
    }
    if (missing.length === 0) continue;
    console.log(`${category.name} (${category.slug}): ${missing.join(", ")}`);
    await generateCategoryImages({ name: category.name, slug: category.slug });
    created += 1;
  }

  if (created === 0) console.log("Every category image is present.");
  else console.log(`Generated artwork for ${created} categories.`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});