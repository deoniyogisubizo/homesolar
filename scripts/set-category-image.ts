/**
 * Applies one image to every product inside a category.
 *
 * Usage:
 *   npx tsx scripts/set-category-image.ts <categorySlug> <imagePath> [--only-placeholder]
 *
 * Example:
 *   npx tsx scripts/set-category-image.ts resistors /images/products/resistor.jpeg
 *   npx tsx scripts/set-category-image.ts diodes-rectifiers /images/products/diode.jpeg --only-placeholder
 *
 * The path is stored as given, so it can be a local file under public/ or a
 * remote URL. Card, gallery and detail images are all updated so the same
 * photo shows everywhere. Safe to run repeatedly.
 *
 * `--only-placeholder` touches just the products still showing the "image
 * coming soon" tile, so products that already have a real photo keep it.
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";
import { isProductPlaceholder } from "../src/lib/product-image";

dotenv.config({ path: ".env.local" });

const args = process.argv.slice(2);
const onlyPlaceholder = args.includes("--only-placeholder");
const [categorySlug, imagePath] = args.filter((arg) => !arg.startsWith("--"));

if (!categorySlug || !imagePath) {
  console.error("Usage: npx tsx scripts/set-category-image.ts <categorySlug> <imagePath> [--only-placeholder]");
  process.exit(1);
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 30000 });

  const category = await Category.findOne({ slug: categorySlug }).select("name slug").lean();
  if (!category) {
    console.error(`No category found with slug "${categorySlug}".`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const products = await Product.find({ category: category._id }).select("name image").lean();
  if (!products.length) {
    console.log(`Category "${category.name}" has no products; nothing to update.`);
    await mongoose.disconnect();
    return;
  }

  const alreadyUsing = products.filter((product) => product.image === imagePath).length;
  const targets = onlyPlaceholder
    ? products.filter((product) => isProductPlaceholder(product.image))
    : products;

  if (!targets.length) {
    console.log(
      `Category "${category.name}": nothing to update ` +
        `(${onlyPlaceholder ? "every product already has a photo" : "no products"}; ${alreadyUsing} already use this image).`,
    );
    await mongoose.disconnect();
    return;
  }

  // One bulk write so 100+ products update in a single round trip.
  const result = await Product.bulkWrite(
    targets.map((product) => ({
      updateOne: {
        filter: { _id: product._id },
        update: {
          $set: {
            image: imagePath,
            gallery: [imagePath],
            images: [{ src: imagePath, thumbSrc: imagePath, alt: product.name }],
          },
        },
      },
    })),
    { ordered: false },
  );

  const skipped = products.length - targets.length;
  console.log(
    `Category "${category.name}": ${targets.length} of ${products.length} products updated ` +
      `(${result.modifiedCount} changed, ${alreadyUsing} already used this image` +
      `${skipped ? `, ${skipped} kept their existing photo` : ""}).`,
  );

  await mongoose.disconnect();
  await revalidateStorefront();
}

/**
 * Asks the running app to drop its storefront caches, so the new image shows
 * immediately on category, search and product pages. The writes are already
 * committed, so a failure here is not fatal.
 */
async function revalidateStorefront() {
  const base = process.env.REVALIDATE_BASE_URL ?? "http://localhost:3000";
  try {
    const response = await fetch(`${base}/api/admin/revalidate-storefront`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (response.ok) {
      console.log("Storefront cache revalidated.");
      return;
    }
    console.log(
      `Storefront cache not revalidated (${response.status}): the script has no admin session. ` +
        `Sign in to the admin and POST /api/admin/revalidate-storefront, save any product, or wait for the cache to expire.`,
    );
  } catch {
    console.log(
      "App is not reachable, so the storefront cache was left alone. " +
        "It refreshes on its own within minutes, or on the next admin product save.",
    );
  }
}

main().catch(async (error) => {
  console.error("Failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});