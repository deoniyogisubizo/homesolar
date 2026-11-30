/**
 * Lists the next N pending image-generation jobs as JSON.
 * A job counts as done when any file with its stem exists in
 * generated-images/<dir>/.
 *
 * Usage: node scripts/next-image-jobs.mjs [count]
 */
import fs from "node:fs";
import path from "node:path";

const GEN_DIR = "generated-images";
const count = Number(process.argv[2] ?? 15);

function stems(dir) {
  const target = path.join(GEN_DIR, dir);
  if (!fs.existsSync(target)) return new Set();
  return new Set(fs.readdirSync(target).map((name) => name.replace(/\.[^.]+$/, "")));
}

const productStems = stems("products");
const categoryStems = stems("categories");

const manifest = JSON.parse(fs.readFileSync(path.join(GEN_DIR, "manifest.json"), "utf8"));
const jobs = [];
for (const product of manifest.products) {
  for (const image of product.images) {
    const stem = `products/${image.file.replace(/^products\//, "").replace(/\.[^.]+$/, "")}`;
    if (!productStems.has(path.basename(stem))) {
      jobs.push({ path: `generated-images/${image.file}`, prompt: image.prompt });
    }
  }
}
for (const category of manifest.categories) {
  const stem = path.basename(category.file).replace(/\.[^.]+$/, "");
  if (!categoryStems.has(stem)) {
    jobs.push({ path: `generated-images/${category.file}`, prompt: category.prompt });
  }
}

const next = jobs.slice(0, count);
console.log(JSON.stringify({ total: jobs.length, done: manifest.products.length * 3 + manifest.categories.length - jobs.length, next }, null, 1));