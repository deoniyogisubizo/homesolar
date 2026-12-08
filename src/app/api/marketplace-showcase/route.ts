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

    // Fetch categories for the sidebar and transform to expected format
    const homeCategories = await Category.find({ showOnHome: true })
      .select("name slug")
      .lean();

    const transformedCategories = homeCategories.map((cat: { _id: { toString: () => string }; name: string; slug: string }) => ({
      id: String(cat._id),
      label: cat.name,
      icon: "",
      href: `/category/${cat.slug}`,
    }));

    const data = buildMarketplaceShowcase({
      storeName: "Solar Home System & Electronic",
      whatsappNumber: "250783110111",
      categories: transformedCategories as any,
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