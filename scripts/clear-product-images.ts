/**
 * Clears every product photo so the catalogue starts from a clean slate:
 * `image`, `images[]` and `gallery[]` all end up empty — no photo, no
 * thumbnail, no placeholder path. Photos are then re-attached one by one from
 * the inventory portal (upload image / take a photo).
 *
 * Raw collection writes on purpose: an empty `image` is a legitimate state
 * (the schema marks it optional) and Mongoose `required` semantics would
 * otherwise reject the write.
 *
 * Usage:
 *   npx tsx scripts/clear-product-images.ts
 */
import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config({ path: ".env.local" });

/** Any product still holding some kind of picture reference. */
const HAS_IMAGE = {
  $or: [
    { image: { $exists: true, $nin: [null, ""] } },
    { "images.0": { $exists: true } },
    { "gallery.0": { $exists: true } },
  ],
};

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const products = mongoose.connection.db?.collection("products");
  if (!products) throw new Error("Could not reach the products collection.");

  const before = await products.countDocuments(HAS_IMAGE);
  const total = await products.countDocuments({});

  const result = await products.updateMany({}, { $set: { image: "", images: [], gallery: [] } });

  const after = await products.countDocuments(HAS_IMAGE);
  const cleared = await products.countDocuments({
    image: "",
    images: { $size: 0 },
    gallery: { $size: 0 },
  });

  console.log(`Products in catalogue: ${total}`);
  console.log(`Products holding an image before: ${before}`);
  console.log(`Documents updated: ${result.modifiedCount} (matched ${result.matchedCount})`);
  console.log(`Products still holding an image: ${after}`);
  console.log(`Products with no image at all: ${cleared}`);

  if (after !== 0) throw new Error("Some products still hold an image — nothing was skipped silently.");

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});