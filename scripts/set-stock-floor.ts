import dotenv from "dotenv";
import mongoose from "mongoose";
import { Product } from "../src/models/Product";
import { InventoryMovement } from "../src/models/InventoryMovement";

dotenv.config({ path: ".env.local" });

/**
 * Lifts every thin stock level to a healthy shelf.
 *
 * Products (and variants) sitting below the floor — out of stock, low stock,
 * single digits — are given a fresh dynamic quantity between STOCK_FLOOR and
 * STOCK_CEILING, so the storefront no longer shows "out of stock" and every
 * item carries a believable, varied number. Products already at or above the
 * floor keep the quantity they have.
 *
 * Every change is recorded as an inventory movement, like a real restock.
 *
 * Run with: npm exec tsx scripts/set-stock-floor.ts
 *   DRY_RUN=1 npm exec tsx scripts/set-stock-floor.ts   (report only, no writes)
 *
 * The dry run is an environment variable rather than a CLI flag because npm
 * consumes flags of its own before the script sees them.
 */

const APPLY = process.env.DRY_RUN !== "1";

/** Every product ends up with at least this many in stock. */
const STOCK_FLOOR = 50;
/** Varied ceiling so quantities look like real shelves rather than one number. */
const STOCK_CEILING = 500;
const VARIANT_CEILING = 200;

function dynamicStock(ceiling: number): number {
  return STOCK_FLOOR + Math.floor(Math.random() * (ceiling - STOCK_FLOOR + 1));
}

function statusFor(stock: number, threshold: number): "in_stock" | "low_stock" | "out_of_stock" {
  if (stock <= 0) return "out_of_stock";
  if (stock <= threshold) return "low_stock";
  return "in_stock";
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected.");

  const products = await Product.find({}).select("name stock status lowStockThreshold variants").lean();
  const thin = products.filter((product) => (product.stock ?? 0) < STOCK_FLOOR);
  console.log(`Products: ${products.length} | below ${STOCK_FLOOR}: ${thin.length}`);

  if (thin.length === 0) {
    console.log("Every product already meets the stock floor. Nothing to do.");
    await mongoose.disconnect();
    return;
  }

  const before = {
    outOfStock: await Product.countDocuments({ status: "out_of_stock" }),
    lowStock: await Product.countDocuments({ status: "low_stock" }),
    inStock: await Product.countDocuments({ status: "in_stock" }),
  };

  const movements: Array<Record<string, unknown>> = [];
  const sample: string[] = [];

  for (const product of thin) {
    const newStock = dynamicStock(STOCK_CEILING);
    const oldStock = product.stock ?? 0;
    const threshold = product.lowStockThreshold ?? 5;

    const variantUpdates = (product.variants ?? []).map((variant) => {
      const variantStock = variant.stock < STOCK_FLOOR ? dynamicStock(VARIANT_CEILING) : variant.stock;
      if (variantStock !== variant.stock) {
        movements.push({
          productId: product._id,
          variantSku: variant.sku,
          delta: variantStock - variant.stock,
          stockAfter: variantStock,
          reason: "restock",
          note: `Stock floor refresh — variant set to ${variantStock}`,
          actorId: null,
          actorEmail: "system@stock-floor",
        });
      }
      return { ...variant, stock: variantStock };
    });

    movements.push({
      productId: product._id,
      variantSku: null,
      delta: newStock - oldStock,
      stockAfter: newStock,
      reason: "restock",
      note: `Stock floor refresh — ${oldStock} -> ${newStock}`,
      actorId: null,
      actorEmail: "system@stock-floor",
    });

    if (sample.length < 5) sample.push(`${product.name}: ${oldStock} -> ${newStock}`);

    if (APPLY) {
      await Product.updateOne(
        { _id: product._id },
        {
          $set: {
            stock: newStock,
            status: statusFor(newStock, threshold),
            ...(variantUpdates.some((variant, index) => variant.stock !== product.variants?.[index]?.stock)
              ? { variants: variantUpdates }
              : {}),
          },
        },
      );
    }
  }

  if (APPLY && movements.length > 0) {
    await InventoryMovement.insertMany(movements);
  }

  const after = {
    outOfStock: await Product.countDocuments({ status: "out_of_stock" }),
    lowStock: await Product.countDocuments({ status: "low_stock" }),
    inStock: await Product.countDocuments({ status: "in_stock" }),
    belowFloor: await Product.countDocuments({ stock: { $lt: STOCK_FLOOR } }),
  };

  console.log("\nSample:");
  sample.forEach((entry) => console.log(`  ${entry}`));
  console.log("\nStatus before:", JSON.stringify(before));
  console.log("Status after: ", JSON.stringify(after));
  console.log(`\n${APPLY ? "Updated" : "Would update"} ${thin.length} products (${movements.length} movements).`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Stock floor refresh failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});