import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

/**
 * Repoints storefront CTAs that still link to categories which no longer exist.
 *
 * When the catalogue is replaced (for example by the Excel inventory import),
 * the seeded category slugs disappear while the homepage content keeps pointing
 * at them, so every "SHOP ..." button returns a 404. Dead category links are
 * sent to the live category index instead, where the real catalogue is listed.
 *
 * Run with: npx tsx scripts/migrate-stale-category-links.ts
 */
async function main() {
  const { connectToDatabase } = await import("../src/lib/mongodb");
  const { SiteContent } = await import("../src/models/SiteContent");
  const { Category } = await import("../src/models/Category");

  await connectToDatabase();

  const slugs = new Set((await Category.find({}).select("slug").lean()).map((category) => category.slug));
  const document = await SiteContent.findOne({ key: "home" });
  if (!document) {
    console.log("No site content document found. Nothing to migrate.");
    process.exit(0);
  }

  const changed: string[] = [];

  const walk = (node: unknown, path: string) => {
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (typeof value === "string" && value.startsWith("/category/")) {
        const slug = value.replace("/category/", "");
        if (!slugs.has(slug)) {
          changed.push(`${path}.${key}: ${value} -> /categories`);
          (node as Record<string, unknown>)[key] = "/categories";
        }
        continue;
      }
      walk(value, `${path}.${key}`);
    }
  };

  walk(document.content, "content");

  if (!changed.length) {
    console.log("No stale category links found.");
    process.exit(0);
  }

  document.markModified("content");
  await document.save();

  console.log("Repointed stale category links:");
  for (const line of changed) console.log(`  - ${line}`);
  process.exit(0);
}

main().catch((error) => {
  console.error("Stale category link migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
