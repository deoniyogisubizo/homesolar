import dotenv from "dotenv";
import { v2 as cloudinary } from "cloudinary";

dotenv.config({ path: ".env.local" });

/**
 * Moves the imported catalogue photos off the "nyereka" folder on Cloudinary.
 *
 * The import uploaded every photo to solarhome/nyereka/solarhome/nyereka/…
 * (a doubled path), and Cloudinary's folder rename cannot see that doubled
 * segment as a folder, so each asset is renamed individually to
 * solarhome/ssh/catalog/… — which also cleans up the doubled path.
 *
 * Re-runnable: assets whose target already exists are skipped, so an
 * interrupted run continues where it stopped.
 *
 * Run with: npm exec tsx scripts/rename-nyereka-photos.ts
 */

const OLD_PREFIX = "solarhome/nyereka/solarhome/nyereka/";
const NEW_PREFIX = "solarhome/ssh/catalog/";

async function main() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const cloudKey = process.env.CLOUDINARY_API_KEY;
  const cloudSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !cloudKey || !cloudSecret) {
    throw new Error("Cloudinary credentials are missing from .env.local.");
  }
  cloudinary.config({ cloud_name: cloudName, api_key: cloudKey, api_secret: cloudSecret, secure: true });

  // Page through every asset under the old prefix.
  let cursor: string | undefined;
  const publicIds: string[] = [];
  do {
    const result = await cloudinary.api.resources({
      type: "upload",
      prefix: OLD_PREFIX,
      max_results: 1000,
      ...(cursor ? { next_cursor: cursor } : {}),
    });
    for (const resource of result.resources ?? []) publicIds.push(resource.public_id as string);
    cursor = result.next_cursor as string | undefined;
  } while (cursor);

  console.log(`Assets under ${OLD_PREFIX}: ${publicIds.length}`);
  if (publicIds.length === 0) return;

  let renamed = 0;
  let skipped = 0;
  let failed = 0;
  const startedAt = Date.now();

  for (const [index, publicId] of publicIds.entries()) {
    const target = publicId.replace(OLD_PREFIX, NEW_PREFIX);
    try {
      // Assets that already moved (from an interrupted run) report as existing.
      await cloudinary.uploader.rename(publicId, target, { overwrite: false });
      renamed += 1;
    } catch (error) {
      const message = (error as { message?: string })?.message ?? "";
      if (/already exists|same public id/i.test(message)) {
        skipped += 1;
      } else {
        failed += 1;
        console.error(`  ! ${publicId}: ${message || error}`);
      }
    }

    if ((index + 1) % 100 === 0 || index + 1 === publicIds.length) {
      const percent = Math.round(((index + 1) / publicIds.length) * 100);
      const minutes = ((Date.now() - startedAt) / 60000).toFixed(1);
      console.log(`  ${index + 1}/${publicIds.length} (${percent}%) — renamed ${renamed}, skipped ${skipped}, failed ${failed} — ${minutes} min`);
    }
  }

  console.log(`\nDone: renamed ${renamed}, skipped ${skipped}, failed ${failed}.`);
}

main().catch((error) => {
  console.error("Photo rename failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});