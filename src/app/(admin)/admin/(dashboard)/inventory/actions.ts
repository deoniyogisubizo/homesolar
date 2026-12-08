"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import { connectToDatabase } from "@/lib/mongodb";
import { Product } from "@/models/Product";
import { InventoryMovement } from "@/models/InventoryMovement";
import { Media } from "@/models/Media";
import { Category } from "@/models/Category";
import { assertSameOrigin, requirePermission } from "@/lib/admin/auth";
import { recordAudit } from "@/lib/admin/audit";
import { actionError, actionOk, fieldErrorsFromZod, runAdminAction, type ActionResult } from "@/lib/admin/action-result";
import { revalidateStorefront } from "@/lib/admin/revalidate";
import { detectImageMime, storeImage } from "@/lib/admin/storage";
import { findMediaUsage } from "@/lib/admin/media-usage";
import { inventoryAdjustSchema } from "@/schemas/inventory";
import { idSchema } from "@/schemas/common";

/** Most photos a single product keeps (front, side, back, detail shots). */
const MAX_PRODUCT_PHOTOS = 8;
/** Photos accepted in one upload/capture batch. */
const MAX_PHOTOS_PER_BATCH = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export async function deleteInventoryAction(input: unknown): Promise<ActionResult<null>> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("inventory:write");
    const parsed = z.object({ id: idSchema }).safeParse(input);
    if (!parsed.success) return actionError("Invalid product.");

    await connectToDatabase();
    const product = await Product.findById(parsed.data.id);
    if (!product) return actionError("Product not found.");

    await product.deleteOne();
    await InventoryMovement.deleteMany({ productId: product._id });

    await recordAudit({
      actor: session,
      action: "delete",
      entity: "inventory",
      entityId: parsed.data.id,
      summary: `Deleted inventory record for ${product.name}`,
      before: { stock: product.stock, status: product.status },
    });

    revalidateStorefront(["products", "homepage", "categories"]);
    revalidatePath("/admin/inventory");
    return actionOk(null);
  });
}

/**
 * The photographer portal: uploads (or camera captures) go straight to
 * Cloudinary and are attached to the product's image set. The first photo on
 * a product always becomes its storefront image, so one capture is enough to
 * publish; the extra angles land in the gallery.
 */
export async function attachProductPhotosAction(
  formData: FormData,
): Promise<
  ActionResult<{
    productId: string;
    imageUrl: string;
    photoCount: number;
    added: number;
    errors: string[];
    photos: Array<{ src: string; thumbSrc: string | null }>;
  }>
> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("inventory:write");

    const parsedId = idSchema.safeParse(String(formData.get("productId") ?? ""));
    if (!parsedId.success) return actionError("Invalid product.");

    const files = formData.getAll("files").filter((entry): entry is File => entry instanceof File);
    if (!files.length) return actionError("Choose or capture at least one photo.");
    if (files.length > MAX_PHOTOS_PER_BATCH) {
      return actionError(`Attach at most ${MAX_PHOTOS_PER_BATCH} photos at a time.`);
    }

    await connectToDatabase();
    const product = await Product.findById(parsedId.data);
    if (!product) return actionError("Product not found.");
    if (product.images.length >= MAX_PRODUCT_PHOTOS) {
      return actionError(`This product already has the maximum of ${MAX_PRODUCT_PHOTOS} photos.`);
    }

    const errors: string[] = [];
    const accepted: Array<{ buffer: Buffer; mimeType: string; name: string }> = [];
    for (const file of files) {
      if (product.images.length + accepted.length >= MAX_PRODUCT_PHOTOS) {
        errors.push(`Only ${MAX_PRODUCT_PHOTOS} photos are kept per product. The rest were skipped.`);
        break;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        errors.push(`${file.name || "Photo"}: larger than 5 MB.`);
        continue;
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const mimeType = detectImageMime(buffer);
      if (!mimeType) {
        errors.push(`${file.name || "Photo"}: only JPEG, PNG, WebP and GIF images are accepted.`);
        continue;
      }
      accepted.push({ buffer, mimeType, name: file.name || "photo" });
    }

    if (!accepted.length) {
      return actionError(errors.join(" ") || "The photos could not be uploaded.");
    }

    const added: Array<{ url: string; thumbUrl: string }> = [];
    for (const file of accepted) {
      try {
        const stored = await storeImage(file.buffer, file.mimeType);
        product.images.push({ src: stored.url, thumbSrc: stored.thumbUrl, alt: product.name });
        if (!product.gallery.includes(stored.url)) product.gallery.push(stored.url);
        added.push({ url: stored.url, thumbUrl: stored.thumbUrl });

        // Mirror the shot into the media library so it can be reused elsewhere.
        await Media.create({
          url: stored.url,
          originalUrl: stored.originalUrl,
          thumbUrl: stored.thumbUrl,
          alt: product.name,
          filename: stored.filename,
          originalName: file.name,
          mimeType: stored.mimeType,
          size: stored.size,
          width: stored.width,
          height: stored.height,
          folder: "products",
          tags: ["product", product.slug],
          uploadedBy: session.id,
        });
      } catch (error) {
        errors.push(`${file.name || "Photo"}: ${error instanceof Error ? error.message : "upload failed"}.`);
      }
    }

    if (!added.length) {
      return actionError(errors.join(" ") || "The photos could not be uploaded.");
    }

    // Keep the storefront image pointing at a photo that exists on the product.
    const hasStoredImage = product.images.some((entry) => entry.src === product.image);
    if (!product.image || !hasStoredImage) {
      product.image = product.images[0].src;
    }
    await product.save();

    await recordAudit({
      actor: session,
      action: "update",
      entity: "inventory",
      entityId: String(product._id),
      summary: `Attached ${added.length} photo${added.length === 1 ? "" : "s"} to ${product.name}`,
      after: { urls: added.map((entry) => entry.url), photoCount: product.images.length },
    });

    // The storefront caches change with the photo; the admin board repaints
    // its rows locally, so no admin route needs revalidating here.
    revalidateStorefront(["products", `product-${product.slug}`, "homepage", "categories"]);
    return actionOk({
      productId: String(product._id),
      imageUrl: product.image,
      photoCount: product.images.length,
      added: added.length,
      errors,
      photos: product.images.map((image) => ({ src: image.src, thumbSrc: image.thumbSrc ?? null })),
    });
  });
}

/** Removes a photo from the product and frees the asset when unused elsewhere. */
const deletePhotoSchema = z.object({
  productId: idSchema,
  url: z.string().trim().url("Invalid photo.").max(2048),
});

async function removeLocalPhotoFiles(urls: Array<string | null | undefined>) {
  for (const url of urls) {
    if (!url || !url.startsWith("/uploads/")) continue;
    const target = path.join(process.cwd(), "public", url.replace(/^\//, ""));
    if (!target.startsWith(path.join(process.cwd(), "public", "uploads"))) continue;
    try {
      await unlink(target);
    } catch {
      continue;
    }
  }
}

async function destroyCloudinaryAsset(publicId: string) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return;

  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  await cloudinary.uploader.destroy(publicId, { resource_type: "image" }).catch(() => undefined);
}

export async function deleteProductPhotoAction(
  input: unknown,
): Promise<ActionResult<{ productId: string; imageUrl: string; photoCount: number; photos: Array<{ src: string; thumbSrc: string | null }> }>> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("inventory:write");
    const parsed = deletePhotoSchema.safeParse(input);
    if (!parsed.success) return actionError("Invalid photo.");

    await connectToDatabase();
    const product = await Product.findById(parsed.data.productId);
    if (!product) return actionError("Product not found.");

    const target = parsed.data.url;
    if (!product.images.some((image) => image.src === target)) {
      return actionError("That photo is no longer on this product.");
    }

    const media = await Media.find({ url: target }).select("filename url thumbUrl originalUrl").lean();
    product.images = product.images.filter((image) => image.src !== target);
    product.gallery = product.gallery.filter((url) => url !== target);

    if (product.image === target) {
      // A product always renders an image; the next photo takes over, and the
      // category image stands in when nothing is left.
      if (product.images[0]) {
        product.image = product.images[0].src;
      } else {
        const category = await Category.findById(product.category).select("image").lean();
        product.image = category?.image || product.image;
      }
    }
    await product.save();

    // Free the asset only when no other product or page still uses it.
    const usage = await findMediaUsage(target);
    if (!usage.length) {
      if ((process.env.MEDIA_STORAGE ?? "local") === "cloudinary") {
        for (const document of media) {
          await destroyCloudinaryAsset(document.filename);
        }
      } else {
        await removeLocalPhotoFiles([target, ...media.map((entry) => entry.url)]);
      }
    }
    if (media.length) await Media.deleteMany({ url: target });

    await recordAudit({
      actor: session,
      action: "delete",
      entity: "inventory",
      entityId: String(product._id),
      summary: `Removed a product photo from ${product.name}`,
      before: { url: target },
      after: { photoCount: product.images.length, imageUrl: product.image },
    });

    revalidateStorefront(["products", `product-${product.slug}`, "homepage", "categories"]);
    return actionOk({
      productId: String(product._id),
      imageUrl: product.image,
      photoCount: product.images.length,
      photos: product.images.map((image) => ({ src: image.src, thumbSrc: image.thumbSrc ?? null })),
    });
  });
}

function statusFor(stock: number, threshold: number | null) {
  const limit = threshold ?? 5;
  if (stock <= 0) return "out_of_stock" as const;
  if (stock <= limit) return "low_stock" as const;
  return "in_stock" as const;
}

export async function adjustInventoryAction(
  input: unknown,
): Promise<ActionResult<{ stockAfter: number; delta: number }>> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("inventory:write");
    const parsed = inventoryAdjustSchema.safeParse(input);
    if (!parsed.success) return actionError("Check the stock adjustment fields.", fieldErrorsFromZod(parsed.error));

    const data = parsed.data;
    await connectToDatabase();
    const product = await Product.findById(data.productId);
    if (!product) return actionError("Product not found.");

    const variant = data.variantSku
      ? product.variants.find((entry) => entry.sku === data.variantSku)
      : undefined;
    if (data.variantSku && !variant) return actionError("That variant no longer exists on this product.");

    const current = variant ? variant.stock : product.stock;
    const next = data.mode === "set" ? data.value : current + data.value;
    if (next < 0) {
      return actionError(`Stock cannot go below zero. Current stock is ${current}.`, {
        value: "Enter a value that leaves at least zero units.",
      });
    }
    if (next > 10_000_000) {
      return actionError("That stock level is too large.", { value: "Enter a smaller stock level." });
    }

    const delta = next - current;
    if (delta === 0) {
      return actionError("The stock level is unchanged. Enter a different value.");
    }

    if (variant) {
      variant.stock = next;
      await product.save();
    } else {
      product.stock = next;
      product.status = statusFor(next, product.lowStockThreshold ?? null);
      await product.save();
    }

    await InventoryMovement.create({
      productId: product._id,
      variantSku: data.variantSku,
      delta,
      stockAfter: next,
      reason: data.reason,
      note: data.note,
      actorId: session.id,
      actorEmail: session.email,
    });

    await recordAudit({
      actor: session,
      action: "update",
      entity: "inventory",
      entityId: String(product._id),
      summary: `Adjusted stock for ${product.name}${data.variantSku ? ` (${data.variantSku})` : ""} by ${delta > 0 ? "+" : ""}${delta}`,
      before: { stock: current },
      after: { stock: next, reason: data.reason, note: data.note || null },
    });

    revalidateStorefront(["products", `product-${product.slug}`, "homepage", "categories"]);
    revalidatePath("/admin/inventory");
    revalidatePath(`/admin/inventory/${product._id}`);
    return actionOk({ stockAfter: next, delta });
  });
}

const updatePriceSchema = z.object({
  productId: idSchema,
  price: z.number().nullable().refine((v) => v === null || (Number.isFinite(v) && v >= 0), "Price must be a positive number or null."),
});

export async function updateProductPriceAction(
  input: unknown,
): Promise<ActionResult<{ productId: string; price: number | null; priceLabel: string }>> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("inventory:write");
    const parsed = updatePriceSchema.safeParse(input);
    if (!parsed.success) return actionError("Invalid price.", fieldErrorsFromZod(parsed.error));

    await connectToDatabase();
    const product = await Product.findById(parsed.data.productId);
    if (!product) return actionError("Product not found.");

    const oldPrice = product.price;
    product.price = parsed.data.price;
    await product.save();

    await recordAudit({
      actor: session,
      action: "update",
      entity: "inventory",
      entityId: String(product._id),
      summary: `Updated price for ${product.name}`,
      before: { price: oldPrice },
      after: { price: product.price },
    });

    revalidateStorefront(["products", `product-${product.slug}`, "homepage", "categories"]);
    revalidatePath("/admin/inventory");

    // Get currency symbol
    const { getSetting } = await import("@/lib/admin/settings");
    const general = await getSetting("general");
    const priceLabel = product.price == null
      ? "Price on request"
      : `${general.currencySymbol} ${product.price.toLocaleString("en-US")}`;

    return actionOk({
      productId: String(product._id),
      price: product.price,
      priceLabel,
    });
  });
}
