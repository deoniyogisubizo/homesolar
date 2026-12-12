"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { Product } from "@/models/Product";
import { assertSameOrigin, requirePermission } from "@/lib/admin/auth";
import { recordAudit } from "@/lib/admin/audit";
import { appendSlugHistory } from "@/lib/seo/slug";
import { actionError, actionOk, fieldErrorsFromZod, runAdminAction, type ActionResult } from "@/lib/admin/action-result";
import { revalidateStorefront } from "@/lib/admin/revalidate";
import { categoryBulkDeleteSchema, categoryInputSchema } from "@/schemas/catalog";
import { idSchema } from "@/schemas/common";
import { Cart } from "@/models/Cart";
import { PopularityScore } from "@/models/PopularityScore";
import { ProductQuestion } from "@/models/ProductQuestion";
import { RelatedProduct } from "@/models/RelatedProduct";
import { Review } from "@/models/Review";
import { Wishlist } from "@/models/Wishlist";

/**
 * Validates a super-category choice: the parent must exist and cannot be the
 * category itself. Returns the ObjectId (or null for a top-level category), or
 * an error result to bubble up from the calling action.
 */
async function resolveParent(
  parent: string | null | undefined,
  selfId: string | undefined,
): Promise<{ parentId: Types.ObjectId | null; error?: ActionResult<never> }> {
  if (!parent) return { parentId: null };
  if (selfId && parent === selfId) {
    return {
      parentId: null,
      error: actionError("A category cannot be its own super category.", { parent: "Choose a different super category." }),
    };
  }
  const exists = await Category.findById(parent).select("_id").lean();
  if (!exists) {
    return { parentId: null, error: actionError("Super category not found.", { parent: "Choose an existing super category." }) };
  }
  return { parentId: exists._id };
}

export async function saveCategoryAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("categories:write");
    const parsed = categoryInputSchema.safeParse(input);
    if (!parsed.success) return actionError("Check the category fields.", fieldErrorsFromZod(parsed.error));

    await connectToDatabase();
    const data = parsed.data;
    const duplicate = await Category.findOne({ slug: data.slug, _id: { $ne: data.id ?? null } })
      .select("_id")
      .lean();
    if (duplicate) return actionError("That URL slug is already in use.", { slug: "Slug already in use." });

    if (data.id) {
      const category = await Category.findById(data.id);
      if (!category) return actionError("Category not found.");
      const { parentId, error } = await resolveParent(data.parent, data.id);
      if (error) return error;
      const before = {
        name: category.name,
        slug: category.slug,
        active: category.active,
        showOnHome: category.showOnHome,
        order: category.order,
      };
      category.name = data.name;
      category.slug = data.slug;
      if (before.slug !== data.slug) {
        category.slugHistory = appendSlugHistory(category.slugHistory, before.slug, data.slug);
      }
      category.description = data.description;
      category.image = data.image;
      category.bannerImage = data.bannerImage;
      category.showOnHome = data.showOnHome;
      category.order = data.order;
      category.active = data.active;
      category.parent = parentId;
      category.seoTitle = data.seoTitle;
      category.seoDescription = data.seoDescription;
      category.noindex = data.noindex;
      category.googleProductCategory = data.googleProductCategory;
      await category.save();

      await recordAudit({
        actor: session,
        action: "update",
        entity: "category",
        entityId: String(category._id),
        summary: `Updated category ${category.name}`,
        before,
        after: {
          name: category.name,
          slug: category.slug,
          active: category.active,
          showOnHome: category.showOnHome,
          order: category.order,
        },
      });
      revalidateStorefront(["categories", "products", "homepage", "navigation", "site-content"]);
      return actionOk({ id: String(category._id) });
    }

    const { parentId, error: parentError } = await resolveParent(data.parent, undefined);
    if (parentError) return parentError;
    const created = await Category.create({ ...data, parent: parentId, slugHistory: [] });
    await recordAudit({
      actor: session,
      action: "create",
      entity: "category",
      entityId: String(created._id),
      summary: `Created category ${created.name}`,
      after: { name: created.name, slug: created.slug, active: created.active },
    });
    revalidateStorefront(["categories", "products", "homepage", "navigation", "site-content"]);
    return actionOk({ id: String(created._id) });
  });
}

/**
 * Deletes a category together with everything filed under it: the category's
 * subcategories (recursively) and every product in them. The confirmation
 * dialog in the categories table spells out the exact counts before this runs.
 *
 * Related records that point at the deleted products (reviews, carts,
 * wishlists, questions, popularity scores, related-product links) are removed
 * too, so nothing is left pointing at a product that no longer exists. Orders
 * keep their own snapshots of what was purchased.
 */
export async function deleteCategoryAction(input: unknown): Promise<ActionResult<{ deletedProducts: number; deletedCategories: number }>> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("categories:write");
    const parsed = z.object({ id: idSchema }).safeParse(input);
    if (!parsed.success) return actionError("Invalid category.");

    await connectToDatabase();
    const category = await Category.findById(parsed.data.id);
    if (!category) return actionError("Category not found.");

    // The whole subtree: this category plus every descendant, so deleting a
    // super category takes its children and their products with it.
    const toDelete: Types.ObjectId[] = [category._id];
    const queue: Types.ObjectId[] = [category._id];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const children = await Category.find({ parent: current }).select("_id").lean();
      for (const child of children) {
        toDelete.push(child._id);
        queue.push(child._id);
      }
    }

    const productIds = await Product.find({ category: { $in: toDelete } }).select("_id").lean();
    const ids = productIds.map((product) => product._id);

    if (ids.length > 0) {
      await Promise.all([
        Review.deleteMany({ productId: { $in: ids } }),
        Wishlist.deleteMany({ productId: { $in: ids } }),
        Cart.updateMany({}, { $pull: { items: { productId: { $in: ids } } } }),
        ProductQuestion.deleteMany({ productId: { $in: ids } }),
        PopularityScore.deleteMany({ productId: { $in: ids } }),
        RelatedProduct.deleteMany({ $or: [{ productId: { $in: ids } }, { relatedProductId: { $in: ids } }] }),
      ]);
      await Product.deleteMany({ _id: { $in: ids } });
    }

    await Category.deleteMany({ _id: { $in: toDelete } });

    await recordAudit({
      actor: session,
      action: "delete",
      entity: "category",
      entityId: parsed.data.id,
      summary: `Deleted category ${category.name} with ${ids.length} product${ids.length === 1 ? "" : "s"}`,
      before: {
        name: category.name,
        slug: category.slug,
        deletedCategories: toDelete.length,
        deletedProducts: ids.length,
      },
    });
    revalidateStorefront(["categories", "products", "homepage", "navigation", "site-content"]);
    return actionOk({ deletedProducts: ids.length, deletedCategories: toDelete.length });
  });
}

export async function bulkCategoryDeleteAction(input: unknown): Promise<ActionResult<{ deleted: number }>> {
  return runAdminAction(async () => {
    await assertSameOrigin();
    const session = await requirePermission("categories:write");
    const parsed = categoryBulkDeleteSchema.safeParse(input);
    if (!parsed.success) return actionError("Invalid categories.");

    await connectToDatabase();
    const { ids } = parsed.data;
    const categories = await Category.find({ _id: { $in: ids } });
    if (!categories.length) return actionError("No matching categories were found.");

    let deleted = 0;

    for (const category of categories) {
      const products = await Product.countDocuments({ category: category._id });
      if (products > 0) {
        return actionError(
          `Category ${category.name} still has ${products} product${products === 1 ? "" : "s"}. Move them to another category or deactivate this category instead.`
        );
      }

      await category.deleteOne();
      deleted += 1;
    }

    await recordAudit({
      actor: session,
      action: "delete",
      entity: "category",
      entityId: null,
      summary: `Bulk deleted ${deleted} category${deleted === 1 ? "" : "s"}`,
      after: { ids, deleted },
    });

    revalidateStorefront(["categories", "products", "homepage", "navigation", "site-content"]);
    return actionOk({ deleted });
  });
}

export async function bulkCategoryDeleteFormAction(formData: FormData): Promise<void> {
  const ids = String(formData.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const intent = String(formData.get("intent") ?? "");
  await bulkCategoryDeleteAction({ ids, intent });
  revalidatePath("/admin/categories");
}
