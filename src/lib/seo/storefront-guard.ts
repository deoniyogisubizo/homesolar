import "server-only";

import { isValidObjectId } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { Page } from "@/models/Page";
import { Product } from "@/models/Product";

export type StorefrontGuard =
  | { action: "continue" }
  | { action: "redirect"; target: string }
  | { action: "not-found" };

const CODE_ROUTES = new Set([
  "_not-found",
  "account",
  "admin",
  "api",
  "cart",
  "categories",
  "category",
  "checkout",
  "contact",
  "delivery",
  "favicon.ico",
  "feeds",
  "forgot-password",
  "indexnow.txt",
  "invoice",
  "login",
  "llms.txt",
  "order",
  "privacy-policy",
  "product",
  "register",
  "reset-password",
  "robots.txt",
  "search",
  "sitemap.xml",
  "terms-and-conditions",
  "wishlist",
]);

const continueRequest: StorefrontGuard = { action: "continue" };

function redirect(target: string): StorefrontGuard {
  return { action: "redirect", target };
}

async function existingSlug(kind: "product" | "category" | "page", slug: string) {
  await connectToDatabase();

  if (kind === "product") {
    return Product.findOne({
      $or: [{ slug }, { slugHistory: slug }],
      publishStatus: { $nin: ["draft", "archived"] },
    })
      .select("slug")
      .lean();
  }

  if (kind === "category") {
    return Category.findOne({
      $or: [{ slug }, { slugHistory: slug }],
      active: { $ne: false },
    })
      .select("slug")
      .lean();
  }

  return Page.findOne({
    $or: [{ slug }, { slugHistory: slug }],
    status: "published",
  })
    .select("slug")
    .lean();
}

/**
 * Cache Components streams the app shell before request-time checks, so a
 * `notFound()` inside a page can be answered with a 200. Running the lookup in
 * Proxy keeps archived and unknown storefront routes on a real 404 status, and
 * lets renamed slugs redirect before the page renders.
 */
export async function guardStorefrontSlug(pathname: string): Promise<StorefrontGuard> {
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length === 2 && segments[0] === "product") {
    const slug = segments[1];
    if (isValidObjectId(slug)) return continueRequest;
    const product = await existingSlug("product", slug);
    if (!product) return { action: "not-found" };
    if (product.slug !== slug) return redirect(`/product/${product.slug}`);
    return continueRequest;
  }

  if (segments.length === 2 && segments[0] === "category") {
    const slug = segments[1];
    const category = await existingSlug("category", slug);
    if (!category) return { action: "not-found" };
    if (category.slug !== slug) return redirect(`/category/${category.slug}`);
    return continueRequest;
  }

  if (segments.length === 1) {
    const slug = segments[0];
    if (CODE_ROUTES.has(slug)) return continueRequest;
    const page = await existingSlug("page", slug);
    if (!page) return { action: "not-found" };
    if (page.slug !== slug) return redirect(`/${page.slug}`);
    return continueRequest;
  }

  return continueRequest;
}