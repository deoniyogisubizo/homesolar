import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

/**
 * Points the storefront "Categories" menu at the live category collection.
 *
 * The menu used to store a snapshot of the categories in SiteContent, which
 * went stale as soon as the catalogue changed. The menu now carries
 * `source: "categories"` so the storefront renders whatever is in the database.
 *
 * Run with: npx tsx scripts/migrate-nav-categories.ts
 */
async function main() {
  const { connectToDatabase } = await import("../src/lib/mongodb");
  const { SiteContent } = await import("../src/models/SiteContent");
  const { Category } = await import("../src/models/Category");

  await connectToDatabase();

  const categories = await Category.find({ active: { $ne: false } }).sort({ order: 1, name: 1 }).select("name slug").lean();
  console.log(`Database categories (${categories.length}):`);
  for (const category of categories) {
    console.log(`  - ${category.name} -> /category/${category.slug}`);
  }

  const document = await SiteContent.findOne({ key: "home" });
  if (!document) {
    console.log("No site content document found. Nothing to migrate.");
    process.exit(0);
  }

  const content = document.content as { header?: { nav?: Array<Record<string, unknown>> } };
  const nav = content?.header?.nav;
  if (!Array.isArray(nav)) {
    console.log("No navigation stored in site content. Nothing to migrate.");
    process.exit(0);
  }

  const categoriesIndex = nav.findIndex((item) => {
    const label = String(item.label ?? "").trim().toLowerCase();
    const href = String(item.href ?? "");
    return label === "categories" || href === "/categories" || href.startsWith("/category/");
  });

  if (categoriesIndex === -1) {
    console.log("No categories menu found in the navigation. Nothing to migrate.");
    process.exit(0);
  }

  const current = nav[categoriesIndex];
  nav[categoriesIndex] = {
    ...current,
    href: "/categories",
    source: "categories",
    children: [],
  };

  document.markModified("content");
  await document.save();

  console.log(`Updated menu item "${current.label}" -> live categories from the database.`);
  process.exit(0);
}

main().catch((error) => {
  console.error("Navigation migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
