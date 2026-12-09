import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { Product } from "@/models/Product";
import { SMALL_PART_CATEGORY_SLUGS } from "@/lib/catalog/small-parts";
import { buildMarketplaceShowcase } from "@/lib/marketplace-showcase";

export async function GET() {
  try {
    await connectToDatabase();

    const smallPartIds = await Category.find({ slug: { $in: [...SMALL_PART_CATEGORY_SLUGS] } })
      .select("_id")
      .lean();
    const smallIds = new Set(smallPartIds.map((category) => String(category._id)));

    const supers = await Category.find({ slug: { $in: ["electronics", "solar-system"] } })
      .select("_id")
      .lean();
    if (!supers.length) return NextResponse.json({ categories: [], frequentlySearched: [], promoSlides: [] });

    const children = await Category.find({ parent: { $in: supers.map((category) => category._id) } })
      .select("_id")
      .lean();

    const allowed = [...supers, ...children]
      .map((category) => category._id)
      .filter((id) => !smallIds.has(String(id)));
    if (!allowed.length) return NextResponse.json({ categories: [], frequentlySearched: [], promoSlides: [] });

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
          publishStatus: { $nin: ["draft", "archived"] },
          category: { $in: allowed },
          image: { $regex: "^https://" },
        },
      },
      { $sample: { size: 8 } },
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

    const pool = products.map((product) => ({
      id: String(product._id),
      name: product.name,
      slug: product.slug,
      image: product.image,
      categoryName: String(product.categoryName ?? ""),
      categorySlug: String(product.categorySlug ?? ""),
    }));

    // Fetch categories for the sidebar and resolve the parent slug used to
    // keep super categories out of the leaf list.
    const homeCategories = await Category.find({ showOnHome: true })
      .select("name slug parent")
      .lean();
    const parentIds = [
      ...new Set(
        homeCategories
          .map((category) => category.parent)
          .filter((parent): parent is NonNullable<typeof parent> => Boolean(parent))
          .map(String),
      ),
    ];
    const parents = await Category.find({ _id: { $in: parentIds } })
      .select("_id slug")
      .lean();
    const parentSlugById = new Map(parents.map((parent) => [String(parent._id), parent.slug]));

    const transformedCategories = homeCategories.map((category) => ({
      id: String(category._id),
      name: category.name,
      slug: category.slug,
      parentSlug: category.parent ? parentSlugById.get(String(category.parent)) ?? null : null,
    }));

    const data = buildMarketplaceShowcase({
      storeName: "Solar Home System & Electronic",
      whatsappNumber: "250783110111",
      categories: transformedCategories,
      products: pool,
    });

    return NextResponse.json(data);
  } catch (error) {
    console.error("Marketplace showcase API error:", error);
    return NextResponse.json(
      { categories: [], frequentlySearched: [], promoSlides: [] },
      { status: 500 }
    );
  }
}