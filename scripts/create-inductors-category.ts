import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import mongoose from "mongoose";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";

dotenv.config({ path: ".env.local" });

/**
 * Creates the "Inductors" leaf under Electronics and files the inductor
 * products that currently sit in Accessories underneath it, so the component
 * categories the shop leads with (resistors, capacitors, diodes, transistors,
 * inductors) each have their own shelf.
 *
 * The category catalogue has no inductors leaf yet: the 85 inductor products
 * (toroid, axial, SMD power inductors…) were harvested into Accessories. This
 * script is idempotent — safe to re-run.
 *
 * Run with: npm exec tsx scripts/create-inductors-category.ts --force
 */

const APPLY = process.argv.includes("--force");
const CATEGORY_IMAGE_DIR = path.join("public", "images", "categories");

const SEED = {
  name: "Inductors",
  slug: "inductors",
  description:
    "Toroid, axial and SMD power inductors for filtering, energy storage and power conversion — from 1µH signal chokes to 330µH wound coils.",
  showOnHome: true,
  accent: "#0e7490",
};

async function generateCategoryImages(seed: typeof SEED): Promise<{ image: string; bannerImage: string }> {
  const imageFile = path.join(CATEGORY_IMAGE_DIR, `${seed.slug}.jpg`);
  const bannerFile = path.join(CATEGORY_IMAGE_DIR, `banner-${seed.slug}.jpg`);

  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="#f3f6fa"/>
  <rect x="30" y="30" width="740" height="740" fill="none" stroke="#e9edf3" stroke-width="6" rx="28"/>
  <circle cx="400" cy="330" r="150" fill="${seed.accent}" opacity="0.14"/>
  <circle cx="400" cy="330" r="150" fill="none" stroke="${seed.accent}" stroke-width="14"/>
  <path d="M400 210v240M310 270h180M310 390h180" stroke="${seed.accent}" stroke-width="16" stroke-linecap="round"/>
  <text x="400" y="580" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="56" font-weight="700" fill="#01264e">${seed.name}</text>
  <text x="400" y="640" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="#5b6b80">Category</text>
</svg>`;

  const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="400" viewBox="0 0 1600 400">
  <rect x="0" y="0" width="18" height="400" fill="${seed.accent}"/>
  <circle cx="200" cy="200" r="90" fill="${seed.accent}" opacity="0.16"/>
  <circle cx="200" cy="200" r="90" fill="none" stroke="${seed.accent}" stroke-width="10"/>
  <path d="M200 150v100M165 175h70M165 225h70" stroke="${seed.accent}" stroke-width="12" stroke-linecap="round"/>
  <text x="360" y="270" font-family="Helvetica, Arial, sans-serif" font-size="72" font-weight="700" fill="#01264e">${seed.name}</text>
</svg>`;

  fs.mkdirSync(CATEGORY_IMAGE_DIR, { recursive: true });
  if (!fs.existsSync(imageFile) && APPLY) {
    await sharp(Buffer.from(card)).flatten({ background: "#f3f6fa" }).jpeg({ quality: 88 }).toFile(imageFile);
    console.log(`  + ${path.relative(process.cwd(), imageFile)}`);
  }
  if (!fs.existsSync(bannerFile) && APPLY) {
    await sharp(Buffer.from(banner)).flatten({ background: "#f3f6fa" }).jpeg({ quality: 88 }).toFile(bannerFile);
    console.log(`  + ${path.relative(process.cwd(), bannerFile)}`);
  }

  return {
    image: `/images/categories/${seed.slug}.jpg`,
    bannerImage: `/images/categories/banner-${seed.slug}.jpg`,
  };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected.");

  const electronics = await Category.findOne({ slug: "electronics" }).select("_id name").lean();
  if (!electronics) throw new Error('Super category "electronics" not found.');

  let inductors = await Category.findOne({ slug: SEED.slug }).lean();
  if (!inductors) {
    const maxOrder =
      (
        await Category.aggregate([
          { $match: { parent: electronics._id } },
          { $group: { _id: null, m: { $max: "$order" } } },
        ]).exec()
      )[0]?.m ?? 0;

    const images = await generateCategoryImages(SEED);
    if (APPLY) {
      const created = await Category.create({
        name: SEED.name,
        slug: SEED.slug,
        description: SEED.description,
        showOnHome: SEED.showOnHome,
        ...images,
        slugHistory: [],
        parent: electronics._id,
        order: maxOrder + 10,
        active: true,
        seoTitle: "",
        seoDescription: "",
        noindex: false,
        googleProductCategory: "",
      });
      console.log(`  + Created category ${SEED.name} (${SEED.slug}) under Electronics at order ${maxOrder + 10}.`);
      inductors = created.toObject();
    } else {
      console.log(`  + Would create category ${SEED.name} (${SEED.slug}) under Electronics.`);
    }
  } else {
    console.log(`  Category ${SEED.name} already exists.`);
  }

  if (!inductors) {
    console.log("Dry run: nothing to move.");
    await mongoose.disconnect();
    return;
  }

  // File the inductor products that still sit elsewhere.
  const targets = await Product.find({ name: /inductor/i }).select("name category").lean();
  const toMove = targets.filter((product) => String(product.category) !== String(inductors!._id));
  console.log(`  Inductor products found: ${targets.length} (${toMove.length} still outside ${SEED.slug}).`);

  if (APPLY && toMove.length > 0) {
    const result = await Product.bulkWrite(
      toMove.map((product) => ({
        updateOne: { filter: { _id: product._id }, update: { $set: { category: inductors!._id } } },
      })),
      { ordered: false },
    );
    console.log(`  Moved ${result.modifiedCount} products into ${SEED.name}.`);
  }

  const inInductors = await Product.countDocuments({ category: inductors._id });
  console.log(`  Products in ${SEED.name}: ${inInductors}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});