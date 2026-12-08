import dotenv from "dotenv";
import mongoose from "mongoose";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";

dotenv.config({ path: ".env.local" });

/**
 * Fills the two homepage slots from the super categories:
 *
 *   bestSellerOrder  ->  Solar System products
 *   featuredOrder    ->  Electronics products
 *
 * Both lists are category-balanced (one product per leaf where possible) and
 * prefer products that carry a real photo, then a higher price, so the slots
 * never fall back to a placeholder card. Idempotent: re-running replaces both
 * lists from scratch.
 *
 * Usage: npx tsx scripts/set-featured-bestseller-super.ts [--force]
 */

const APPLY = process.argv.includes("--force");
/** Depth beyond the 6 the homepage shows, so the order still reads sensibly. */
const SLOTS = 10;

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN (pass --force to write)"}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected.");

  // ---- 1. Resolve each super category to the set of leaf ids under it. ----
  const categories = await Category.find({}).select("name slug parent order").lean();
  const childrenByParent = new Map<string, typeof categories>();
  for (const c of categories) {
    const key = String(c.parent ?? "");
    childrenByParent.set(key, [...(childrenByParent.get(key) ?? []), c]);
  }

  const supers = categories.filter((c) => !c.parent);
  if (supers.length !== 2) {
    console.warn(`! expected 2 super categories, found ${supers.length}: ${supers.map((s) => s.slug).join(", ")}`);
  }

  function leavesOf(superId: string): Array<{ slug: string; name: string; ids: string[] }> {
    const slugs = new Set<string>();
    const walk = (id: string) => {
      for (const child of childrenByParent.get(id) ?? []) {
        slugs.add(String(child._id));
        walk(String(child._id));
      }
    };
    walk(superId);
    const ids = [...slugs].map((s) => new mongoose.Types.ObjectId(s));
    const names = categories.filter((c) => slugs.has(String(c._id)));
    return names.map((c) => ({ slug: c.slug, name: c.name, ids: [c._id as mongoose.Types.ObjectId] }));
  }

  const bySlug = new Map(supers.map((s) => [s.slug, s]));
  const solarSuper = bySlug.get("solar-system");
  const electronicsSuper = bySlug.get("electronics");
  if (!solarSuper || !electronicsSuper) {
    throw new Error('Super categories "solar-system" and "electronics" must both exist.');
  }

  const solarLeaves = leavesOf(String(solarSuper._id));
  const electronicsLeaves = leavesOf(String(electronicsSuper._id));
  const solarIds = solarLeaves.flatMap((l) => l.ids);
  const electronicsIds = electronicsLeaves.flatMap((l) => l.ids);

  console.log(`Solar System leaves: ${solarLeaves.length} | Electronics leaves: ${electronicsLeaves.length}`);

  // ---- 2. Clear both lists so re-runs are repeatable. ----
  if (APPLY) {
    await Product.updateMany({}, { $set: { featuredOrder: null, bestSellerOrder: null } });
  }
  console.log("Cleared existing featured/best-seller orders.");

  // ---- 3. One product per leaf first (so every category is represented),
  //         then top up with the strongest remaining products. ----
  function pickFor(ids: mongoose.Types.ObjectId[], slots: number) {
    const chosen: Array<{ id: mongoose.Types.ObjectId; name: string; leaf: string; price: number }> = [];
    const used = new Set<string>();

    const leaves = ids
      .map((id) => {
        const cat = categories.find((c) => String(c._id) === String(id));
        return { id, slug: cat?.slug ?? String(id) };
      })
      .sort((a, b) => a.slug.localeCompare(b.slug));

    async function bestIn(leafId: mongoose.Types.ObjectId) {
      return (
        (await Product.findOne({
          category: leafId,
          publishStatus: "active",
          image: { $nin: ["", null] },
          price: { $gt: 0 },
        })
          .sort({ price: -1, stock: -1 })
          .select("_id name price")
          .lean()) ??
        (await Product.findOne({ category: leafId, publishStatus: "active", price: { $gt: 0 } })
          .sort({ price: -1, stock: -1 })
          .select("_id name price")
          .lean())
      );
    }

    return (async () => {
      for (const leaf of leaves) {
        const p = await bestIn(leaf.id);
        if (p && !used.has(String(p._id))) {
          used.add(String(p._id));
          chosen.push({ id: p._id as mongoose.Types.ObjectId, name: p.name, leaf: leaf.slug, price: p.price });
        }
      }
      if (chosen.length < slots) {
        const extra = await Product.find({ category: { $in: ids }, publishStatus: "active", price: { $gt: 0 } })
          .sort({ price: -1, stock: -1 })
          .select("_id name price category")
          .lean();
        for (const p of extra) {
          if (chosen.length >= slots) break;
          if (used.has(String(p._id))) continue;
          used.add(String(p._id));
          chosen.push({
            id: p._id as mongoose.Types.ObjectId,
            name: p.name,
            leaf: categories.find((c) => String(c._id) === String(p.category))?.slug ?? "?",
            price: p.price,
          });
        }
      }
      return chosen;
    })();
  }

  const bestSellers = await pickFor(solarIds, SLOTS);
  const featured = await pickFor(electronicsIds, SLOTS);

  if (APPLY) {
    for (const [index, p] of bestSellers.entries()) {
      await Product.updateOne({ _id: p.id }, { $set: { bestSellerOrder: index + 1 } });
    }
    for (const [index, p] of featured.entries()) {
      await Product.updateOne({ _id: p.id }, { $set: { featuredOrder: index + 1 } });
    }
  }

  // ---- 4. Report. ----
  console.log(`\nBEST SELLERS (Solar System) - ${bestSellers.length}:`);
  bestSellers.forEach((p, i) => console.log(`  ${i + 1}. ${p.name} [${p.leaf}] - ${p.price} RWF`));
  console.log(`\nFEATURED (Electronics) - ${featured.length}:`);
  featured.forEach((p, i) => console.log(`  ${i + 1}. ${p.name} [${p.leaf}] - ${p.price} RWF`));

  const missingSolar = solarLeaves.filter((l) => !bestSellers.some((p) => p.leaf === l.slug));
  const missingElectronics = electronicsLeaves.filter((l) => !featured.some((p) => p.leaf === l.slug));
  if (missingSolar.length) {
    console.log(`\nSolar leaves with no product to feature: ${missingSolar.map((l) => l.slug).join(", ")}`);
  }
  if (missingElectronics.length) {
    console.log(`Electronics leaves with no product to feature: ${missingElectronics.map((l) => l.slug).join(", ")}`);
  }

  await mongoose.disconnect();
  console.log(`\nDone${APPLY ? "" : " (dry run - nothing written)"}.`);
}

main().catch(async (error) => {
  console.error("Failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});