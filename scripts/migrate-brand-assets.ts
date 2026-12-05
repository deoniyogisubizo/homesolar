import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

/**
 * Repoints stored records from the retired brand assets to the current ones.
 *
 * The `public/logo` folder was replaced: `logo-option-2.png` (header, footer,
 * auth pages and invoices) and `product-placeholder.webp` (539 products with
 * no photo) no longer exist. Stored settings, site content and product image
 * arrays still point at them, so every one of those references is rewritten to
 * the new files:
 *
 *   /logo/logo-option-2.png                 -> /logo/solarhome-logo.png
 *   /logo/product-placeholder.webp          -> /logo/image-coming-soon-placeholder.webp
 *   /images/products/component-placeholder.jpg -> /logo/image-coming-soon-placeholder.webp
 *
 * Run with: npx tsx scripts/migrate-brand-assets.ts [--dry-run]
 */

const APPLY = !process.argv.includes("--dry-run");

const LEGACY_LOGOS = ["/logo/logo-option-2.png", "/logo/logo-option-1.png"];
const NEW_LOGO = "/logo/solarhome-logo.png";
const NEW_PLACEHOLDER = "/logo/image-coming-soon-placeholder.webp";
const LEGACY_PLACEHOLDERS = [
  "/logo/product-placeholder.webp",
  "/logo/image-coming-soon-placeholder.png",
  "/images/products/component-placeholder.jpg",
];

async function main() {
  const { connectToDatabase } = await import("../src/lib/mongodb");
  const { Product } = await import("../src/models/Product");
  const { Setting } = await import("../src/models/Setting");
  const { SiteContent } = await import("../src/models/SiteContent");

  await connectToDatabase();

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);

  // ---- Products: image, gallery[] and images[] -------------------------
  const products = await Product.find({
    $or: [
      { image: { $in: [...LEGACY_LOGOS, ...LEGACY_PLACEHOLDERS] } },
      { gallery: { $in: [...LEGACY_LOGOS, ...LEGACY_PLACEHOLDERS] } },
      { "images.src": { $in: [...LEGACY_LOGOS, ...LEGACY_PLACEHOLDERS] } },
      { "images.thumbSrc": { $in: [...LEGACY_LOGOS, ...LEGACY_PLACEHOLDERS] } },
    ],
  })
    .select("name slug image gallery images")
    .lean();

  let productsChanged = 0;
  for (const product of products) {
    const nextImage = remap(product.image);
    const nextGallery = (product.gallery ?? []).map(remap);
    const nextImages = (product.images ?? []).map((image) => ({
      ...image,
      src: remap(image.src),
      thumbSrc: image.thumbSrc ? remap(image.thumbSrc) : image.thumbSrc,
    }));

    if (
      nextImage === product.image &&
      JSON.stringify(nextGallery) === JSON.stringify(product.gallery) &&
      JSON.stringify(nextImages) === JSON.stringify(product.images)
    ) {
      continue;
    }

    productsChanged += 1;
    if (APPLY) {
      await Product.updateOne(
        { _id: product._id },
        { $set: { image: nextImage, gallery: nextGallery, images: nextImages } },
      );
    }
  }
  console.log(`Products repointed to the new placeholder: ${productsChanged} (of ${products.length} matched)`);

  // ---- Settings: brand logos -------------------------------------------
  const general = await Setting.findOne({ key: "general" });
  if (general) {
    const value = (general.value ?? {}) as Record<string, unknown>;
    const patch: Record<string, string> = {};
    if (typeof value.logo === "string" && LEGACY_LOGOS.includes(value.logo)) {
      patch.logo = NEW_LOGO;
    }
    if (typeof value.logoLight === "string" && LEGACY_LOGOS.includes(value.logoLight)) {
      patch.logoLight = NEW_LOGO;
    }
    if (Object.keys(patch).length) {
      general.value = { ...value, ...patch };
      general.markModified("value");
      if (APPLY) await general.save();
      console.log(`Settings general: ${Object.keys(patch).join(", ")} -> ${NEW_LOGO}`);
    } else {
      console.log("Settings general: already current.");
    }
  }

  const invoices = await Setting.findOne({ key: "invoices" });
  if (invoices) {
    const value = (invoices.value ?? {}) as Record<string, unknown>;
    const business = (value.business ?? {}) as Record<string, unknown>;
    if (typeof business.logo === "string" && [...LEGACY_LOGOS, ...LEGACY_PLACEHOLDERS].includes(business.logo)) {
      invoices.value = { ...value, business: { ...business, logo: NEW_LOGO } };
      invoices.markModified("value");
      if (APPLY) await invoices.save();
      console.log(`Settings invoices: business.logo -> ${NEW_LOGO}`);
    } else {
      console.log("Settings invoices: already current.");
    }
  }

  // ---- Site content: any stored logo/placeholder path -------------------
  const siteContent = await SiteContent.findOne({ key: "home" });
  if (siteContent) {
    const changed: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (!node || typeof node !== "object") return;
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        if (typeof value === "string") {
          if (LEGACY_LOGOS.includes(value)) {
            changed.push(`${path}.${key}: ${value} -> ${NEW_LOGO}`);
            (node as Record<string, unknown>)[key] = NEW_LOGO;
          } else if (LEGACY_PLACEHOLDERS.includes(value)) {
            changed.push(`${path}.${key}: ${value} -> ${NEW_PLACEHOLDER}`);
            (node as Record<string, unknown>)[key] = NEW_PLACEHOLDER;
          }
          continue;
        }
        walk(value, `${path}.${key}`);
      }
    };

    walk(siteContent.content, "content");

    if (!changed.length) {
      console.log("Site content: already current.");
    } else {
      siteContent.markModified("content");
      if (APPLY) await siteContent.save();
      console.log("Site content repointed:");
      for (const line of changed) console.log(`  - ${line}`);
    }
  }

  process.exit(0);
}

function remap(value: string | null | undefined): string {
  if (!value) return value ?? "";
  if (LEGACY_LOGOS.includes(value)) return NEW_LOGO;
  if (LEGACY_PLACEHOLDERS.includes(value)) return NEW_PLACEHOLDER;
  return value;
}

main().catch((error) => {
  console.error("Brand asset migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});