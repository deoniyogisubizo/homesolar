import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import mongoose from "mongoose";
import { Category } from "../src/models/Category";

dotenv.config({ path: ".env.local" });

const APPLY = !process.argv.includes("--dry-run");

/**
 * Creates the two super categories — Electronics and Solar System — files the
 * existing electronics categories underneath Electronics, and adds the
 * subcategories the catalogue needs. Idempotent: safe to re-run, it only
 * fills in what is missing.
 *
 * Run with: npx tsx scripts/create-super-categories.ts [--dry-run]
 */

type CategorySeed = {
  name: string;
  slug: string;
  description: string;
  showOnHome: boolean;
  /** Accent used when generating the placeholder category image. */
  accent: string;
};

const SUPER_ELECTRONICS: CategorySeed = {
  name: "Electronics",
  slug: "electronics",
  description:
    "Components, modules, boards and tools for electronics projects and repairs — sensors, microcontrollers, motors, displays, audio gear and workshop equipment.",
  showOnHome: false,
  accent: "#0069bb",
};

const SUPER_SOLAR: CategorySeed = {
  name: "Solar System",
  slug: "solar-system",
  description:
    "Complete solar power systems: solar panels, batteries, charge controllers, inverters, solar lighting and the accessories that tie a system together.",
  showOnHome: false,
  accent: "#e08a00",
};

// Existing electronics categories stay exactly as they are — they only gain a
// parent so the catalogue reads as one tree.
const EXISTING_ELECTRONICS_SLUGS = [
  "accessories",
  "diodes-rectifiers",
  "igbts",
  "integrated-circuits",
  "logic-ics",
  "mosfets",
  "memory-ics",
  "optoelectronics-sensors",
  "potentiometers",
  "resistors",
  "switches",
  "transistors",
];

const NEW_ELECTRONICS: CategorySeed[] = [
  {
    name: "Sensors & Modules",
    slug: "sensors-modules",
    description: "Ready-to-use sensor and function modules: temperature, gas, motion, touch, wireless and driver modules.",
    showOnHome: true,
    accent: "#0f766e",
  },
  {
    name: "Microcontrollers & Boards",
    slug: "microcontrollers-boards",
    description: "Arduino, ESP32, ESP8266, GSM and other development boards and modules for smart projects.",
    showOnHome: true,
    accent: "#4338ca",
  },
  {
    name: "Motors & Pumps",
    slug: "motors-pumps",
    description: "Stepper motors, servo motors and DC water pumps for automation and projects.",
    showOnHome: true,
    accent: "#b45309",
  },
  {
    name: "Displays",
    slug: "displays",
    description: "LCD screens, TV backlight strips, booster boards and display accessories.",
    showOnHome: true,
    accent: "#0369a1",
  },
  {
    name: "Audio",
    slug: "audio",
    description: "Speakers, woofers, tweeters, microphones, amplifiers, radios, headsets and stands.",
    showOnHome: true,
    accent: "#7c3aed",
  },
  {
    name: "Tools & Equipment",
    slug: "tools-equipment",
    description: "Soldering stations, rework tools, multimeters, screwdrivers, pliers and workshop supplies.",
    showOnHome: true,
    accent: "#334155",
  },
  {
    name: "Home & Kitchen",
    slug: "home-appliances",
    description: "Household appliances and accessories: irons, kettles, fridge guards, safes.",
    showOnHome: true,
    accent: "#be185d",
  },
];

const NEW_SOLAR: CategorySeed[] = [
  {
    name: "Solar Panels",
    slug: "solar-panels",
    description: "Monocrystalline and polycrystalline solar panels for homes, businesses and off-grid systems.",
    showOnHome: true,
    accent: "#0369a1",
  },
  {
    name: "Solar Batteries",
    slug: "solar-batteries",
    description: "Lithium and lead-acid batteries for solar storage and backup power.",
    showOnHome: true,
    accent: "#15803d",
  },
  {
    name: "Charge Controllers",
    slug: "charge-controllers",
    description: "MPPT and PWM solar charge controllers that keep batteries safely charged.",
    showOnHome: true,
    accent: "#a16207",
  },
  {
    name: "Solar Inverters",
    slug: "solar-inverters",
    description: "Power inverters and inverter chargers that turn battery or solar DC into AC power.",
    showOnHome: true,
    accent: "#1d4ed8",
  },
  {
    name: "Solar Lighting",
    slug: "solar-lighting",
    description: "Solar street lamps, flood lights and portable LED lights for indoor and outdoor use.",
    showOnHome: true,
    accent: "#ca8a04",
  },
  {
    name: "Solar Accessories",
    slug: "solar-accessories",
    description: "Battery management systems, changeover switches, cables and mounting hardware for solar systems.",
    showOnHome: true,
    accent: "#4d7c0f",
  },
];

const CATEGORY_IMAGE_DIR = path.join("public", "images", "categories");

/** SVG text nodes need XML-escaped content ("Tools & Equipment" needs entities). */
const AMP = String.fromCharCode(38) + "amp;";
const LT = String.fromCharCode(60) + "lt;";
const GT = String.fromCharCode(62) + "gt;";
const escapeXml = (value: string): string =>
  value.split("&").join(AMP).split("<").join(LT).split(">").join(GT);

/**
 * Branded placeholder card + banner for a category that has no photography
 * yet, matching the neutral style of the product placeholder.
 */
async function generateCategoryImages(seed: CategorySeed): Promise<{ image: string; bannerImage: string }> {
  const imageFile = path.join(CATEGORY_IMAGE_DIR, `${seed.slug}.jpg`);
  const bannerFile = path.join(CATEGORY_IMAGE_DIR, `banner-${seed.slug}.jpg`);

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
  <rect width="1600" height="400" fill="#f3f6fa"/>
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

async function upsertCategory(
  seed: CategorySeed,
  parentId: mongoose.Types.ObjectId | null,
  order: number,
): Promise<mongoose.Types.ObjectId> {
  const existing = await Category.findOne({ slug: seed.slug });
  const update: Record<string, unknown> = {
    name: seed.name,
    description: seed.description,
    showOnHome: seed.showOnHome,
    order,
    parent: parentId,
    active: true,
  };

  if (existing) {
    const next: Record<string, unknown> = { ...update };
    // Keep a hand-picked image if one is already attached.
    if (!existing.image) next.image = `/images/categories/${seed.slug}.jpg`;
    if (!existing.bannerImage) next.bannerImage = `/images/categories/banner-${seed.slug}.jpg`;
    if (APPLY) await Category.updateOne({ _id: existing._id }, { $set: next });
    return existing._id as mongoose.Types.ObjectId;
  }

  const images = await generateCategoryImages(seed);
  if (!APPLY) return new mongoose.Types.ObjectId();
  const created = await Category.create({
    ...seed,
    ...images,
    slugHistory: [],
    parent: parentId,
    order,
    active: true,
    seoTitle: "",
    seoDescription: "",
    noindex: false,
    googleProductCategory: "",
  });
  return created._id as mongoose.Types.ObjectId;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected.");

  // 1. Super categories.
  const electronicsId = await upsertCategory(SUPER_ELECTRONICS, null, 1);
  const solarId = await upsertCategory(SUPER_SOLAR, null, 2);
  console.log(`Super categories: Electronics=${electronicsId} Solar System=${solarId}`);

  // 2. Re-parent the existing electronics categories under Electronics.
  let reParented = 0;
  let order = 10;
  for (const slug of EXISTING_ELECTRONICS_SLUGS) {
    const existing = await Category.findOne({ slug });
    if (!existing) {
      console.warn(`  ! existing category "${slug}" not found — skipped`);
      continue;
    }
    const parentChanged = String(existing.parent ?? "") !== String(electronicsId);
    if (APPLY && parentChanged) {
      await Category.updateOne({ _id: existing._id }, { $set: { parent: electronicsId } });
    }
    if (parentChanged) reParented += 1;
    order += 10;
  }
  console.log(`Re-parented existing electronics categories: ${reParented}`);

  // 3. New electronics subcategories.
  for (const seed of NEW_ELECTRONICS) {
    const id = await upsertCategory(seed, electronicsId, order);
    console.log(`  + ${seed.name} (${id})`);
    order += 10;
  }

  // 4. New solar subcategories.
  order = 20;
  for (const seed of NEW_SOLAR) {
    const id = await upsertCategory(seed, solarId, order);
    console.log(`  + ${seed.name} (${id})`);
    order += 10;
  }

  // 5. Report the tree.
  const all = await Category.find({}).sort({ order: 1, name: 1 }).lean();
  console.log(`\nCategory tree (${all.length} categories):`);
  const byParent = new Map<string, typeof all>();
  for (const category of all) {
    const key = String(category.parent ?? "");
    byParent.set(key, [...(byParent.get(key) ?? []), category]);
  }
  const printNode = (category: (typeof all)[number], depth: number) => {
    const count = byParent.get(String(category._id))?.length ?? 0;
    console.log(`${"  ".repeat(depth)}- ${category.name} (${category.slug})${count ? ` [${count} sub]` : ""}`);
    for (const child of byParent.get(String(category._id)) ?? []) printNode(child, depth + 1);
  };
  for (const category of byParent.get("") ?? []) printNode(category, 0);

  await mongoose.disconnect();
  console.log("\nDone.");
}

main().catch(async (error) => {
  console.error("Super category setup failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});