import "server-only";

import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { Product } from "@/models/Product";
import { SMALL_PART_CATEGORY_SLUGS } from "@/lib/catalog/small-parts";

/**
 * Real-product pool for the marketplace showcase.
 *
 * Deliberately NOT a `"use cache"` function: the cards and the rotating promo
 * image have to change on every visit, which a cached function cannot do (it
 * would return the same set until the page revalidated).
 */
export type ShowcasePoolProduct = {
  id: string;
  name: string;
  slug: string;
  image: string;
  categoryName: string;
  categorySlug: string;
};

const PUBLIC_PRODUCT = { publishStatus: { $nin: ["draft", "archived"] } } as const;

/** Photographed products from Electronics and Solar System, minus small parts. */
export async function getShowcaseProductPool(limit = 8): Promise<ShowcasePoolProduct[]> {
  await connectToDatabase();

  const smallPartIds = await Category.find({ slug: { $in: [...SMALL_PART_CATEGORY_SLUGS] } })
    .select("_id")
    .lean();
  const smallIds = new Set(smallPartIds.map((category) => String(category._id)));

  const supers = await Category.find({ slug: { $in: ["electronics", "solar-system"] } })
    .select("_id")
    .lean();
  if (!supers.length) return [];

  const children = await Category.find({ parent: { $in: supers.map((category) => category._id) } })
    .select("_id")
    .lean();

  const allowed = [...supers, ...children]
    .map((category) => category._id)
    .filter((id) => !smallIds.has(String(id)));
  if (!allowed.length) return [];

  const products = await Product.aggregate<{
    _id: unknown;
    name: string;
    slug: string;
    image: string;
    categoryName: string;
    categorySlug: string;
  }>([
    {
      $match: {
        ...PUBLIC_PRODUCT,
        category: { $in: allowed },
        image: { $regex: "^https://" },
      },
    },
    { $sample: { size: limit } },
    { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" } },
    { $unwind: "$category" },
    {
      $project: {
        _id: 1,
        name: 1,
        slug: 1,
        image: 1,
        categoryName: "$category.name",
        categorySlug: "$category.slug",
      },
    },
  ]).exec();

  return products.map((product) => ({
    id: String(product._id),
    name: product.name,
    slug: product.slug,
    image: product.image,
    categoryName: String(product.categoryName ?? ""),
    categorySlug: String(product.categorySlug ?? ""),
  }));
}