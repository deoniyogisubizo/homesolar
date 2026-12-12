"use cache";

import { cacheLife, cacheTag, unstable_noStore } from "next/cache";
import { isValidObjectId, Types, type QueryFilter } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { cataloguePriceTiers } from "@/lib/price-bands";
import { Category, type CategoryDocument } from "@/models/Category";
import { Product, type ProductDocument } from "@/models/Product";
import { Review } from "@/models/Review";
import { SiteContent } from "@/models/SiteContent";
import { Campaign } from "@/models/Campaign";
import { Page } from "@/models/Page";
import { serializeCategory, serializeProduct, serializeReview } from "@/lib/serialize";
import { normalizeSiteContent } from "@/lib/site-defaults";
import { PRODUCT_PLACEHOLDER_PATHS } from "@/lib/product-image";
import { SMALL_PART_CATEGORY_SLUGS } from "@/lib/catalog/small-parts";
import { filterNavCategories, sortNavCategories } from "@/lib/catalog/nav-visibility";
import {
  EXPLORE_CATEGORY_CAPS,
  EXPLORE_FEED_PAGE_SIZE,
  isBrowseHiddenCategorySlug,
  shouldResetRotation,
  SMALL_PART_EXPLORE_CAP,
  toObjectId,
} from "@/lib/explore-feed";
import {
  getEffectivePrice,
  quoteForVariants,
  type PricingCampaign,
  type PricingContext,
} from "@/lib/pricing";
import type {
  Category as CategoryType,
  HeroProduct as HeroProductType,
  NavCategory as NavCategoryType,
  Product as ProductType,
  Review as ReviewType,
  ReviewSummary,
  SiteContentData,
  StorePage,
} from "@/types";

const HOME_PRODUCT_LIMIT = 6;
const HERO_SIDE_PRODUCT_LIMIT = 6;
// Dynamic pool sizes - larger pool for better randomization
const DYNAMIC_POOL_SIZE = 30;
/** Deeper than DYNAMIC_POOL_SIZE so category round-robin still has depth left. */
const FEATURED_POOL_SIZE = 90;
const PUBLIC_PRODUCT: QueryFilter<ProductDocument> = {
  publishStatus: { $nin: ["draft", "archived"] },
};
const PUBLIC_CATEGORY: QueryFilter<CategoryDocument> = { active: { $ne: false } };


// Slug → category id resolution, memoized briefly: the showcase pools run on
// every request and the category list barely moves.
let smallPartIdsCache: { ids: Types.ObjectId[]; at: number } | null = null;
const SMALL_PART_TTL_MS = 60_000;

async function smallPartCategoryIds(): Promise<Types.ObjectId[]> {
  if (smallPartIdsCache && Date.now() - smallPartIdsCache.at < SMALL_PART_TTL_MS) {
    return smallPartIdsCache.ids;
  }
  await connectToDatabase();
  const categories = await Category.find({ slug: { $in: [...SMALL_PART_CATEGORY_SLUGS] } })
    .select("_id")
    .lean();
  const ids = categories.map((category) => category._id as Types.ObjectId);
  smallPartIdsCache = { ids, at: Date.now() };
  return ids;
}

/**
 * Ids of the categories kept out of the storefront browse surfaces (Explore
 * Products, featured picks, hero side products) — see src/lib/explore-feed.ts.
 * Memoized briefly: the showcase pools run on every request.
 */
let hiddenBrowseIdsCache: { ids: Types.ObjectId[]; at: number } | null = null;
const HIDDEN_BROWSE_TTL_MS = 60_000;

async function hiddenBrowseCategoryIds(): Promise<Types.ObjectId[]> {
  if (hiddenBrowseIdsCache && Date.now() - hiddenBrowseIdsCache.at < HIDDEN_BROWSE_TTL_MS) {
    return hiddenBrowseIdsCache.ids;
  }
  await connectToDatabase();
  const categories = await Category.find({}).select("_id slug").lean();
  const ids = categories
    .filter((category) => isBrowseHiddenCategorySlug(category.slug))
    .map((category) => category._id as Types.ObjectId);
  hiddenBrowseIdsCache = { ids, at: Date.now() };
  return ids;
}

export type StorefrontCampaign = {
  id: string;
  name: string;
  slug: string;
  startsAt: string;
  endsAt: string;
  discountType: "percent" | "fixed";
  value: number;
  storefront: {
    saleEnabled: boolean;
    saleHeading: string;
    saleText: string;
    primaryCtaLabel: string;
    primaryCtaHref: string;
    secondaryCtaLabel: string;
    secondaryCtaHref: string;
    promoEnabled: boolean;
    promoEyebrow: string;
    promoTitle: string;
    promoDiscountText: string;
    promoImage: string;
    promoHref: string;
    bannerEnabled: boolean;
    bannerEyebrow: string;
    bannerTitle: string;
    bannerSubtitle: string;
    bannerImage: string;
    bannerCtaLabel: string;
    bannerCtaHref: string;
    countdownEnabled: boolean;
  };
};

export async function getSiteContent(): Promise<SiteContentData> {
  cacheLife("minutes");
  cacheTag("site-content", "homepage");

  await connectToDatabase();
  const document = await SiteContent.findOne({ key: "home" }).lean();
  return normalizeSiteContent(document?.content);
}

export async function getPricingCampaigns(): Promise<PricingCampaign[]> {
  cacheLife("minutes");
  cacheTag("campaigns");

  await connectToDatabase();
  const now = new Date();
  const campaigns = await Campaign.find({
    active: true,
    endedAt: null,
    pausedAt: null,
    startsAt: { $lte: now },
    endsAt: { $gte: now },
  })
    .sort({ priority: -1, discountType: 1, value: -1 })
    .lean();

  return campaigns.map((campaign) => ({
    id: campaign._id.toString(),
    name: campaign.name,
    startsAt: campaign.startsAt,
    endsAt: campaign.endsAt,
    discountType: campaign.discountType,
    value: campaign.value,
    scope: campaign.scope,
    categoryIds: campaign.categoryIds.map(String),
    productIds: campaign.productIds.map(String),
    excludedProductIds: campaign.excludedProductIds.map(String),
    priority: campaign.priority,
    stackWithCoupons: campaign.stackWithCoupons,
    active: campaign.active,
    pausedAt: campaign.pausedAt,
    endedAt: campaign.endedAt,
  }));
}

export async function getActiveCampaignDisplay(): Promise<StorefrontCampaign | null> {
  cacheLife("minutes");
  cacheTag("campaigns");

  await connectToDatabase();
  const now = new Date();
  const campaign = await Campaign.findOne({
    active: true,
    endedAt: null,
    pausedAt: null,
    startsAt: { $lte: now },
    endsAt: { $gte: now },
  })
    .sort({ priority: -1, createdAt: -1 })
    .lean();

  if (!campaign) return null;

  return {
    id: campaign._id.toString(),
    name: campaign.name,
    slug: campaign.slug,
    startsAt: campaign.startsAt.toISOString(),
    endsAt: campaign.endsAt.toISOString(),
    discountType: campaign.discountType,
    value: campaign.value,
    storefront: campaign.storefront,
  };
}

export async function getHomeCategories(): Promise<CategoryType[]> {
  cacheLife("minutes");
  cacheTag("categories");

  await connectToDatabase();
  const [categories, counts] = await Promise.all([
    Category.find({ ...PUBLIC_CATEGORY, showOnHome: true }).sort({ order: 1 }).lean(),
    publicProductCounts(),
  ]);

  const countByCategory = new Map(counts.map((row) => [String(row._id), row.count]));

  return filterNavCategories(
    categories.map((category) =>
      serializeCategory(category, countByCategory.get(category._id.toString()) ?? 0),
    ),
  );
}

export async function getAllCategories(): Promise<CategoryType[]> {
  cacheLife("minutes");
  cacheTag("categories");

  await connectToDatabase();
  const [categories, counts] = await Promise.all([
    Category.find(PUBLIC_CATEGORY).sort({ order: 1 }).populate("parent", "slug").lean(),
    publicProductCounts(),
  ]);

  const countByCategory = new Map(counts.map((row) => [String(row._id), row.count]));

  return categories.map((category) =>
    serializeCategory(category, countByCategory.get(category._id.toString()) ?? 0),
  );
}

/**
 * Super categories ("Electronics", "Solar System") with their subcategories
 * nested underneath. Super-category product counts include every product in
 * their subcategories so the totals stay meaningful on the landing pages.
 */
export async function getCategoryTree(): Promise<CategoryType[]> {
  cacheLife("minutes");
  cacheTag("categories");

  await connectToDatabase();
  const [categories, counts] = await Promise.all([
    Category.find(PUBLIC_CATEGORY).sort({ order: 1, name: 1 }).lean(),
    publicProductCounts(),
  ]);

  const countByCategory = new Map(counts.map((row) => [String(row._id), row.count]));
  const serialized = categories.map((category) =>
    serializeCategory(category, countByCategory.get(category._id.toString()) ?? 0),
  );

  const childrenByParent = new Map<string, CategoryType[]>();
  for (const category of serialized) {
    if (!category.parentId) continue;
    const siblings = childrenByParent.get(category.parentId) ?? [];
    siblings.push(category);
    childrenByParent.set(category.parentId, siblings);
  }

  return serialized
    .filter((category) => !category.parentId)
    .map((superCategory) => {
      const children = childrenByParent.get(superCategory.id) ?? [];
      const total = children.reduce((sum, child) => sum + (child.productCount ?? 0), 0);
      return {
        ...superCategory,
        productCount: superCategory.productCount || total,
        children: children.map((child) => ({
          ...child,
          productCount: child.productCount ?? 0,
        })),
      };
    });
}

export async function getInStockCategories(): Promise<CategoryType[]> {
  cacheLife("minutes");
  cacheTag("categories");

  await connectToDatabase();
  const [categories, counts] = await Promise.all([
    Category.find(PUBLIC_CATEGORY).sort({ order: 1 }).populate("parent", "slug").lean(),
    publicInStockProductCounts(),
  ]);

  const countByCategory = new Map(counts.map((row) => [String(row._id), row.count]));

  return filterNavCategories(
    categories
      .map((category) => serializeCategory(category, countByCategory.get(category._id.toString()) ?? 0))
      .filter((category) => (countByCategory.get(category.id) ?? 0) > 0),
  );
}

/**
 * Categories shown in the storefront navigation dropdown.
 * Read straight from the database so the menu always matches the catalogue,
 * minus the navigation-hidden leaves (see src/lib/catalog/nav-visibility.ts).
 */
export async function getNavCategories(): Promise<NavCategoryType[]> {
  cacheLife("minutes");
  cacheTag("categories");

  await connectToDatabase();
  const categories = await Category.find(PUBLIC_CATEGORY)
    .sort({ order: 1, name: 1 })
    .select("name slug order")
    .lean();

  return sortNavCategories(
    filterNavCategories(
      categories.map((category) => ({
        id: category._id.toString(),
        name: category.name,
        slug: category.slug,
        order: category.order ?? 0,
      })),
    ),
  ).map((category) => ({ id: category.id, name: category.name, slug: category.slug }));
}

export async function getCategoryBySlug(slug: string): Promise<CategoryType | null> {
  cacheLife("minutes");
  cacheTag("categories", `category-${slug}`);

  await connectToDatabase();
  const category = await Category.findOne({ slug, ...PUBLIC_CATEGORY }).lean();
  if (!category) return null;

  const [count, childDocs] = await Promise.all([
    Product.countDocuments({ category: category._id, ...PUBLIC_PRODUCT }),
    Category.find({ parent: category._id, ...PUBLIC_CATEGORY }).sort({ order: 1, name: 1 }).lean(),
  ]);

  const serialized = serializeCategory(category, count);
  if (!childDocs.length) return serialized;

  return {
    ...serialized,
    children: childDocs.map((child) => serializeCategory(child)),
  };
}

export async function getBestSellingProducts(productIds: string[] = []): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const manualIds = productIds.filter(isValidObjectId);

  const products = manualIds.length
    ? await Product.find({ _id: { $in: manualIds }, ...PUBLIC_PRODUCT })
        .populate("category")
        .lean()
    : await Product.find({ ...PUBLIC_PRODUCT, bestSellerOrder: { $ne: null } })
        .sort({ bestSellerOrder: 1 })
        .limit(HOME_PRODUCT_LIMIT)
        .populate("category")
        .lean();

  const ordered = manualIds.length
    ? manualIds
        .map((id) => products.find((product) => product._id.toString() === id))
        .filter((product): product is NonNullable<typeof product> => Boolean(product))
    : products;

  return ordered
    .slice(0, HOME_PRODUCT_LIMIT)
    .map((product) => withPricing(serializeProduct(product as never), context));
}

export async function getFeaturedProducts(productIds: string[] = []): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const manualIds = productIds.filter(isValidObjectId);

  const products = manualIds.length
    ? await Product.find({ _id: { $in: manualIds }, ...PUBLIC_PRODUCT })
        .populate("category")
        .lean()
    : await Product.find({ ...PUBLIC_PRODUCT, featuredOrder: { $ne: null } })
        .sort({ featuredOrder: 1 })
        .limit(HOME_PRODUCT_LIMIT)
        .populate("category")
        .lean();

  const ordered = manualIds.length
    ? manualIds
        .map((id) => products.find((product) => product._id.toString() === id))
        .filter((product): product is NonNullable<typeof product> => Boolean(product))
    : products;

  return ordered
    .slice(0, HOME_PRODUCT_LIMIT)
    .map((product) => withPricing(serializeProduct(product as never), context));
}

export async function getInStockProducts(
  limit = HOME_PRODUCT_LIMIT,
  page = 1,
): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const products = await Product.find({ ...PUBLIC_PRODUCT, stock: { $gt: 0 } })
    .sort({ stock: -1, bestSellerOrder: 1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate("category")
    .lean();

  return products.map((product) => withPricing(serializeProduct(product as never), context));
}

/**
 * Resolves a super-category slug to the ids of every category beneath it.
 * Mirrors the Solar System lookup used by the Best Selling section so the two
 * homepage halves stay symmetrical: solar hardware and electronics hardware.
 */
async function superCategoryIds(slug: string): Promise<Types.ObjectId[]> {
  await connectToDatabase();
  const superCategory = await Category.findOne({ slug }).select("_id").lean();
  const childIds = await Category.find({ parent: superCategory?._id ?? null }).select("_id").lean();
  const ids = [superCategory?._id, ...childIds.map((child) => child._id)].filter(
    (id): id is Types.ObjectId => Boolean(id),
  );
  return ids;
}

/**
 * Dynamic featured products - randomized on each request.
 *
 * The Featured section is the Electronics counterpart of the solar-branded
 * Best Selling section, so its rotating pool is drawn from the Electronics
 * tree. Small-part leaves (passives, discretes, ICs) are held back the same way
 * they are for best sellers, so the shelf shows main electronics hardware.
 */
export async function getDynamicFeaturedProducts(
  limit = HOME_PRODUCT_LIMIT,
): Promise<ProductType[]> {
  // Force no cache - fresh randomization on each request
  unstable_noStore();
  cacheTag("products", "dynamic-featured");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const tiers = await cataloguePriceTiers();
  const smallParts = await smallPartCategoryIds();

  const electronicsIds = await superCategoryIds("electronics");
  if (!electronicsIds.length) return [];
  const hiddenBrowse = await hiddenBrowseCategoryIds();
  const pool = electronicsIds.filter(
    (id) =>
      !smallParts.some((small) => small.equals(id)) &&
      !hiddenBrowse.some((hidden) => hidden.equals(id)),
  );
  if (!pool.length) return [];

  // Candidate pool, ranked by: real image > featuredOrder (set by the seed
  // script) > price > stock. `category` is $lookup'd to a full document.
  type FeaturedRow = Omit<ProductDocument, "category"> & {
    _id: Types.ObjectId;
    category: CategoryDocument & { _id: Types.ObjectId };
  };
  const ranked = await Product.aggregate<FeaturedRow>([
    { $match: { ...PUBLIC_PRODUCT, category: { $in: pool }, stock: { $gt: 0 } } },
    {
      $addFields: {
        priority: {
          $add: [
            { $cond: [{ $in: ["$images.0.src", PRODUCT_PLACEHOLDER_PATHS] }, 0, 100] },
            { $cond: [{ $ne: ["$featuredOrder", null] }, 50, 0] },
            { $cond: [{ $gt: ["$price", tiers.mid] }, 30, 0] },
            { $cond: [{ $gt: ["$price", tiers.budget] }, 20, 0] },
            { $cond: [{ $gt: ["$stock", 100] }, 10, 0] },
          ],
        },
      },
    },
    { $sort: { priority: -1 } },
    { $limit: FEATURED_POOL_SIZE },
    {
      $lookup: {
        from: "categories",
        localField: "category",
        foreignField: "_id",
        as: "category",
      },
    },
    { $unwind: "$category" },
  ]).exec();

  // Round-robin over the ranked pool so a deep leaf (audio carries the most
  // electronics SKUs) cannot fill every slot; leftovers fill in afterwards.
  const byLeaf = new Map<string, FeaturedRow[]>();
  for (const product of ranked) {
    const key = String(product.category?._id ?? "");
    byLeaf.set(key, [...(byLeaf.get(key) ?? []), product]);
  }
  const leaves = [...byLeaf.values()];
  const picked: FeaturedRow[] = [];
  const used = new Set<string>();
  for (let depth = 0; picked.length < limit && leaves.some((l) => l.length > depth); depth += 1) {
    for (const leaf of leaves) {
      if (picked.length >= limit) break;
      const candidate = leaf[depth];
      if (candidate && !used.has(String(candidate._id))) {
        used.add(String(candidate._id));
        picked.push(candidate);
      }
    }
  }
  for (const product of ranked) {
    if (picked.length >= limit) break;
    if (used.has(String(product._id))) continue;
    used.add(String(product._id));
    picked.push(product);
  }

  return picked
    .slice(0, limit)
    .map((product) => withPricing(serializeProduct(product as never), context));
}

/**
 * Dynamic best selling products - randomized on each request
 * Balanced across price tiers for variety
 */
export async function getDynamicBestSellingProducts(
  limit = HOME_PRODUCT_LIMIT,
): Promise<ProductType[]> {
  unstable_noStore();
  cacheTag("products", "dynamic-bestseller");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const tiers = await cataloguePriceTiers();
  const smallParts = await smallPartCategoryIds();

  // Get a diverse pool across price tiers
  const [budget, midRange, premium] = await Promise.all([
    Product.aggregate<ProductDocument>([
      { $match: { ...PUBLIC_PRODUCT, category: { $nin: smallParts }, price: { $gte: 0, $lte: tiers.budget }, stock: { $gte: 50 } } },
      { $sample: { size: Math.ceil(limit * 0.5) } },
      { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" } },
      { $unwind: "$category" },
    ]).exec(),
    Product.aggregate<ProductDocument>([
      { $match: { ...PUBLIC_PRODUCT, category: { $nin: smallParts }, price: { $gt: tiers.budget, $lte: tiers.mid }, stock: { $gte: 50 } } },
      { $sample: { size: Math.ceil(limit * 0.3) } },
      { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" } },
      { $unwind: "$category" },
    ]).exec(),
    Product.aggregate<ProductDocument>([
      { $match: { ...PUBLIC_PRODUCT, category: { $nin: smallParts }, price: { $gt: tiers.mid }, stock: { $gte: 30 } } },
      { $sample: { size: Math.ceil(limit * 0.2) } },
      { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" } },
      { $unwind: "$category" },
    ]).exec(),
  ]);

  // Combine and shuffle
  const combined = [...budget, ...midRange, ...premium];
  // Fisher-Yates shuffle for true randomization
  for (let i = combined.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }

  return combined.slice(0, limit).map((product) => withPricing(serializeProduct(product as never), context));
}

/**
 * Dynamic best sellers restricted to the Solar System tree (the Best Selling
 * section's left column is solar-branded, so its initial card pool must be
 * solar too, and keep rotating on every request).
 */
export async function getDynamicSolarSystemBestSellers(
  limit = HOME_PRODUCT_LIMIT,
): Promise<ProductType[]> {
  unstable_noStore();
  cacheTag("products", "dynamic-bestseller-solar");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const smallParts = await smallPartCategoryIds();

  const solarCategoryIds = await superCategoryIds("solar-system");
  if (!solarCategoryIds.length) return [];
  // Solar hardware only: add-ons such as cables and brackets are not the main
  // product, so they stay out of the rotating Best Selling pool.
  const solarPool = solarCategoryIds.filter((id) => !smallParts.some((small) => small.equals(id)));

  // Solar hardware is expensive and stock-seeded at 50, so the catalogue-wide
  // price tiers would only return a couple of picks. Draw straight from the
  // Solar System tree instead so the six-card pool is always full.
  const products = await Product.aggregate<ProductDocument>([
    { $match: { ...PUBLIC_PRODUCT, category: { $in: solarPool }, stock: { $gt: 0 } } },
    { $sample: { size: limit } },
    { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" } },
    { $unwind: "$category" },
  ]).exec();

  return products.map((product) => withPricing(serializeProduct(product as never), context));
}

/**
 * Dynamic hero side products - randomized per category
 */
export async function getDynamicHeroProductsByCategory(): Promise<Record<string, HeroProductType[]>> {
  unstable_noStore();
  cacheTag("products", "categories", "dynamic-hero");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const smallParts = await smallPartCategoryIds();

  // Get random products per category
  const hiddenBrowse = await hiddenBrowseCategoryIds();
  const products = await Product.aggregate<ProductDocument>([
    { $match: { ...PUBLIC_PRODUCT, category: { $nin: [...smallParts, ...hiddenBrowse] } } },
    { $sample: { size: DYNAMIC_POOL_SIZE * 3 } }, // Larger pool for category diversity
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "categories",
        localField: "category",
        foreignField: "_id",
        as: "category",
      },
    },
    { $unwind: "$category" },
  ]).exec();

  const grouped: Record<string, HeroProductType[]> = {};

  for (const product of products) {
    const serialized = withPricing(serializeProduct(product as never), context);
    const categoryId = serialized.category.id;
    if (!categoryId) continue;

    const group = (grouped[categoryId] ??= []);
    if (group.length >= HERO_SIDE_PRODUCT_LIMIT) continue;

    const price = serialized.pricing?.effectivePrice ?? serialized.price;
    const compareAtPrice =
      serialized.pricing && serialized.pricing.discountPercent > 0
        ? serialized.pricing.originalPrice
        : serialized.compareAtPrice ?? null;

    group.push({
      id: serialized.id,
      name: serialized.cardTitle || serialized.name,
      slug: serialized.slug,
      image: serialized.image,
      price,
      compareAtPrice: compareAtPrice && price != null && compareAtPrice > price ? compareAtPrice : null,
    });
  }

  return grouped;
}

/**
 * How many small-part products a browse surface (Explore Products shelf, search
 * results) carries at most. These surfaces lead with the main hardware;
 * component parts stay fully browsable in their own category pages.
 */
const SMALL_PART_RESULT_CAP = 10;

/** One page of the Explore Products feed. */
export type ExploreFeedPage = {
  products: ProductType[];
  /** Products this page is showing, so the caller can record them as seen. */
  shownIds: string[];
  /** Products this visitor has not been shown yet, after this page. */
  remaining: number;
};

/**
 * Explore Products page: a fresh random draw of main hardware plus small
 * allowances of component parts, minus everything this visitor has already
 * been shown.
 *
 * Accessories get their own small allowance (they are the catalogue's biggest
 * leaf, so they are visible in Explore without crowding out the hardware),
 * and the remaining small-part categories keep the shared slice. When a
 * visitor has already been shown most of the catalogue the rotation resets so
 * the shelf stays full and the cycle starts again.
 */
export async function getExploreFeedPage(options: {
  /** Product ids this visitor has already been shown. */
  excludeIds?: string[];
}): Promise<ExploreFeedPage> {
  unstable_noStore();
  cacheTag("products", "explore-feed");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const smallParts = await smallPartCategoryIds();
  const hiddenBrowse = await hiddenBrowseCategoryIds();

  // Browse-hidden categories never surface, in any pool.
  const smallPartsShown = smallParts.filter((id) => !hiddenBrowse.some((hidden) => hidden.equals(id)));

  // Per-category allowances: accessories leads, then resistors, capacitors and
  // audio. Categories that are missing from the tree simply contribute nothing.
  const boostSlugs = ["accessories", "resistors", "capacitors", "audio"] as const;
  const boostCategoryDocs = await Category.find({ slug: { $in: [...boostSlugs] } })
    .select("_id slug")
    .lean();
  const idsBySlug = new Map<string, Types.ObjectId[]>();
  for (const doc of boostCategoryDocs) {
    const ids = idsBySlug.get(doc.slug) ?? [];
    ids.push(doc._id as Types.ObjectId);
    idsBySlug.set(doc.slug, ids);
  }
  const boostPools = boostSlugs.map((slug) => ({
    slug,
    ids: (idsBySlug.get(slug) ?? []).filter((id) => !hiddenBrowse.some((hidden) => hidden.equals(id))),
    limit: EXPLORE_CATEGORY_CAPS[slug] ?? 0,
  }));
  const boostedIds = [...idsBySlug.values()].flat();

  // Everything else: the other small-part categories and the main hardware.
  const otherSmallPartIds = smallPartsShown.filter(
    (id) => !boostedIds.some((boosted) => boosted.equals(id)),
  );
  const smallPartLimit = SMALL_PART_EXPLORE_CAP;

  const boostTotal = boostPools.reduce((sum, pool) => sum + pool.limit, 0);
  const mainLimit = Math.max(1, EXPLORE_FEED_PAGE_SIZE - boostTotal - smallPartLimit);

  const exclude = (options.excludeIds ?? [])
    .map((id) => toObjectId(id))
    .filter((id): id is Types.ObjectId => Boolean(id));

  const draw = async (exclusions: Types.ObjectId[]) => {
    const seenFilter = exclusions.length > 0 ? { _id: { $nin: exclusions } } : {};
    const lookup = {
      $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category" },
    };
    const sample = async (ids: Types.ObjectId[], size: number) =>
      size > 0 && ids.length > 0
        ? Product.aggregate<ProductDocument>([
            { $match: { ...PUBLIC_PRODUCT, ...seenFilter, stock: { $gt: 0 }, category: { $in: ids } } },
            { $sample: { size } },
            lookup,
            { $unwind: "$category" },
          ]).exec()
        : [];

    const [main, otherSmall, ...boosted] = await Promise.all([
      sample(
        (await Category.find({ ...PUBLIC_CATEGORY, _id: { $nin: [...smallPartsShown, ...hiddenBrowse] } })
          .select("_id")
          .lean()).map((category) => category._id as Types.ObjectId),
        mainLimit,
      ),
      sample(otherSmallPartIds, smallPartLimit),
      ...boostPools.map((pool) => sample(pool.ids, pool.limit)),
    ]);

    return { main, otherSmall, boosted };
  };

  let pools = await draw(exclude);
  if (exclude.length > 0 && shouldResetRotation(pools.main.length, mainLimit)) {
    // The visitor has cycled through most of the catalogue: start a fresh
    // rotation instead of serving a half-empty shelf.
    pools = await draw([]);
  }

  const products = [
    ...pools.main,
    ...pools.boosted.flat(),
    ...pools.otherSmall,
  ];
  const shownIds = products.map((product) => String((product as { _id?: Types.ObjectId })._id));

  const remaining = await Product.countDocuments({
    ...PUBLIC_PRODUCT,
    stock: { $gt: 0 },
    category: { $nin: hiddenBrowse },
    _id: { $nin: [...new Set([...exclude.map(String), ...shownIds])] },
  });

  return {
    products: products.map((product) => withPricing(serializeProduct(product as never), context)),
    shownIds,
    remaining,
  };
}

export async function getHeroProductsByCategory(): Promise<Record<string, HeroProductType[]>> {
  cacheLife("minutes");
  cacheTag("products", "categories");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const products = await Product.find(PUBLIC_PRODUCT)
    .sort({ createdAt: -1 })
    .populate("category")
    .lean();

  const grouped: Record<string, HeroProductType[]> = {};

  for (const product of products) {
    const serialized = withPricing(serializeProduct(product as never), context);
    const categoryId = serialized.category.id;
    if (!categoryId) continue;

    const group = (grouped[categoryId] ??= []);
    if (group.length >= HERO_SIDE_PRODUCT_LIMIT) continue;

    const price = serialized.pricing?.effectivePrice ?? serialized.price;
    const compareAtPrice =
      serialized.pricing && serialized.pricing.discountPercent > 0
        ? serialized.pricing.originalPrice
        : serialized.compareAtPrice ?? null;

    group.push({
      id: serialized.id,
      name: serialized.cardTitle || serialized.name,
      slug: serialized.slug,
      image: serialized.image,
      price,
      compareAtPrice: compareAtPrice && price != null && compareAtPrice > price ? compareAtPrice : null,
    });
  }

  return grouped;
}

export async function getProductBySlug(slug: string): Promise<ProductType | null> {
  cacheLife("minutes");
  cacheTag("products", `product-${slug}`);

  await connectToDatabase();
  const product = await Product.findOne({ slug, ...PUBLIC_PRODUCT }).populate("category").lean();
  if (!product) return null;
  const context = await storefrontPricingContext();
  return withPricing(serializeProduct(product as never), context);
}

export async function getProductById(id: string): Promise<ProductType | null> {
  if (!isValidObjectId(id)) return null;

  cacheLife("minutes");
  cacheTag("products", `product-${id}`);

  await connectToDatabase();
  const product = await Product.findOne({ _id: id, ...PUBLIC_PRODUCT }).populate("category").lean();
  if (!product) return null;
  const context = await storefrontPricingContext();
  return withPricing(serializeProduct(product as never), context);
}

export async function getProductBySlugOrId(value: string): Promise<ProductType | null> {
  if (isValidObjectId(value)) {
    return getProductById(value);
  }
  return getProductBySlug(value);
}

export async function getProductRedirect(slug: string): Promise<string | null> {
  cacheLife("minutes");
  cacheTag("products");

  await connectToDatabase();
  const product = await Product.findOne({ slugHistory: slug, ...PUBLIC_PRODUCT })
    .select("slug")
    .lean();
  return product?.slug ?? null;
}

export async function getCategoryRedirect(slug: string): Promise<string | null> {
  cacheLife("minutes");
  cacheTag("categories");

  await connectToDatabase();
  const category = await Category.findOne({ slugHistory: slug, ...PUBLIC_CATEGORY })
    .select("slug")
    .lean();
  return category?.slug ?? null;
}

export async function getPageRedirect(slug: string): Promise<string | null> {
  cacheLife("minutes");
  cacheTag("pages");

  await connectToDatabase();
  const page = await Page.findOne({ slugHistory: slug, status: "published" })
    .select("slug")
    .lean();
  return page?.slug ?? null;
}

export async function getRelatedProducts(
  productId: string,
  categorySlug: string,
  relatedIds: string[],
): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products", `related-${productId}`);

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const byId = new Map<string, ProductType>();

  if (relatedIds.length) {
    const products = await Product.find({ _id: { $in: relatedIds }, ...PUBLIC_PRODUCT })
      .populate("category")
      .lean();
    for (const product of products) {
      const serialized = withPricing(serializeProduct(product as never), context);
      byId.set(serialized.id, serialized);
    }
  }

  if (byId.size < 4) {
    const category = await Category.findOne({ slug: categorySlug }).select("_id").lean();
    if (category) {
      const fill = await Product.find({
        category: category._id,
        _id: { $ne: productId },
        ...PUBLIC_PRODUCT,
      })
        .sort({ createdAt: 1 })
        .limit(8)
        .populate("category")
        .lean();

      for (const product of fill) {
        const serialized = withPricing(serializeProduct(product as never), context);
        if (serialized.id !== productId && !byId.has(serialized.id)) {
          byId.set(serialized.id, serialized);
        }
        if (byId.size >= 4) break;
      }
    }
  }

  const ordered = relatedIds.map((id) => byId.get(id)).filter(Boolean) as ProductType[];
  const orderedIds = new Set(ordered.map((product) => product.id));
  const fallback = Array.from(byId.values()).filter((product) => !orderedIds.has(product.id));

  return [...ordered, ...fallback].slice(0, 4);
}

export async function getProductReviews(
  productId: string,
  page = 1,
  limit = 6,
): Promise<{ items: ReviewType[]; total: number; page: number; limit: number }> {
  cacheLife("minutes");
  cacheTag("reviews", `reviews-${productId}`);

  await connectToDatabase();
  if (!isValidObjectId(productId)) {
    return { items: [], total: 0, page, limit };
  }

  const safePage = Math.max(1, page);
  const safeLimit = Math.min(Math.max(1, limit), 50);
  const [reviews, total] = await Promise.all([
    Review.find({ productId, status: "approved" })
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Review.countDocuments({ productId, status: "approved" }),
  ]);

  return {
    items: reviews.map((review) => serializeReview(review as never)),
    total,
    page: safePage,
    limit: safeLimit,
  };
}

export async function getProductReviewSummary(productId: string): Promise<ReviewSummary> {
  cacheLife("minutes");
  cacheTag("reviews", `reviews-${productId}`);

  await connectToDatabase();
  if (!isValidObjectId(productId)) return { count: 0, average: 0 };

  const [summary] = await Review.aggregate<{ count: number; average: number }>([
    { $match: { productId: new Types.ObjectId(productId), status: "approved" } },
    { $group: { _id: null, count: { $sum: 1 }, average: { $avg: "$rating" } } },
  ]);

  return {
    count: summary?.count ?? 0,
    average: summary?.average ?? 0,
  };
}

/**
 * Products filed under a category (subcategories included, so
 * /category/electronics lists everything beneath it).
 *
 * Pass `limit` for a single page: the query then skips and limits in the
 * database instead of loading the whole shelf, which keeps the category pages
 * (and the "load more" requests behind them) cheap on the largest leaves.
 */
export async function getProductsByCategorySlug(
  slug: string,
  options: { page?: number; limit?: number } = {},
): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products", `category-${slug}`);

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const category = await Category.findOne({ slug, ...PUBLIC_CATEGORY }).select("_id").lean();
  if (!category) return [];

  // Super categories carry no products directly: gather the subcategories so
  // /category/electronics lists everything filed underneath it.
  const childIds = await Category.find({ parent: category._id, ...PUBLIC_CATEGORY })
    .select("_id")
    .lean();
  const categoryIds = [category._id, ...childIds.map((child) => child._id)];

  const filter = { category: { $in: categoryIds }, ...PUBLIC_PRODUCT };
  const limit = options.limit && options.limit > 0 ? Math.floor(options.limit) : null;
  const query = Product.find(filter).sort({ createdAt: 1 }).populate("category");
  const products = limit
    ? await query.skip((Math.max(1, options.page ?? 1) - 1) * limit).limit(limit).lean()
    : await query.lean();

  return products.map((product) => withPricing(serializeProduct(product as never), context));
}

/** How many products a category shelf carries, subcategories included. */
export async function getCategoryProductCount(slug: string): Promise<number> {
  cacheLife("minutes");
  cacheTag("products", `category-${slug}`);

  await connectToDatabase();
  const category = await Category.findOne({ slug, ...PUBLIC_CATEGORY }).select("_id").lean();
  if (!category) return 0;

  const childIds = await Category.find({ parent: category._id, ...PUBLIC_CATEGORY })
    .select("_id")
    .lean();
  const categoryIds = [category._id, ...childIds.map((child) => child._id)];

  return Product.countDocuments({ category: { $in: categoryIds }, ...PUBLIC_PRODUCT });
}

export async function searchProducts(
  query: string,
  options: { categoryIn?: string[]; categoryNin?: string[] } = {},
): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const trimmed = query.trim();

  // Department filtering happens in the database, before the result cap:
  // filtering 48 alphabetical matches afterwards would empty one department.
  // The caller passes category ids resolved from the (already loaded) tree so
  // this cached function performs no extra round trips.
  const toIds = (values: string[] | undefined): Types.ObjectId[] =>
    (values ?? []).filter(isValidObjectId).map((value) => new Types.ObjectId(value));
  const categoryIn = toIds(options.categoryIn);
  const categoryNin = toIds(options.categoryNin);
  const departmentFilter: QueryFilter<ProductDocument> | undefined = categoryIn.length
    ? { category: { $in: categoryIn } }
    : categoryNin.length
      ? { category: { $nin: categoryNin } }
      : undefined;
  const matchingCategories = trimmed
    ? await Category.find({
        ...PUBLIC_CATEGORY,
        name: { $regex: escapeRegex(trimmed), $options: "i" },
      })
        .select("_id")
        .lean()
    : [];

  const searchConditions: QueryFilter<ProductDocument>[] = trimmed
    ? [
        { name: { $regex: escapeRegex(trimmed), $options: "i" } },
        { description: { $regex: escapeRegex(trimmed), $options: "i" } },
        { shortDescription: { $regex: escapeRegex(trimmed), $options: "i" } },
        { tags: { $regex: escapeRegex(trimmed), $options: "i" } },
      ]
    : [];

  if (matchingCategories.length) {
    searchConditions.push({
      category: { $in: matchingCategories.map((category) => category._id) },
    });
  }

  const base: QueryFilter<ProductDocument> = trimmed
    ? { $and: [PUBLIC_PRODUCT, { $or: searchConditions }] }
    : { ...PUBLIC_PRODUCT };
  const filter: QueryFilter<ProductDocument> = departmentFilter
    ? { ...base, ...departmentFilter }
    : base;

  // Search results lead with the main products: small-part categories are
  // fetched as a separate capped slice, so accessories and other component
  // parts cannot fill the whole result page. Their own category pages still
  // list every product.
  const smallParts = await smallPartCategoryIds();
  const restrictSmallParts = (restrict: "exclude" | "only"): QueryFilter<ProductDocument> => {
    if (!smallParts.length) return filter;
    const condition: QueryFilter<ProductDocument> =
      restrict === "exclude" ? { category: { $nin: smallParts } } : { category: { $in: smallParts } };
    return { $and: [filter, condition] };
  };

  const [main, small] = await Promise.all([
    Product.find(restrictSmallParts("exclude"))
      .sort({ bestSellerOrder: 1, name: 1 })
      .limit(48)
      .populate("category")
      .lean(),
    smallParts.length
      ? Product.find(restrictSmallParts("only"))
          .sort({ bestSellerOrder: 1, name: 1 })
          .limit(SMALL_PART_RESULT_CAP)
          .populate("category")
          .lean()
      : [],
  ]);

  const products = [...main, ...small];

  return products.map((product) => withPricing(serializeProduct(product as never), context));
}

export async function getProductSlugs(): Promise<string[]> {
  cacheLife("minutes");
  cacheTag("products");

  await connectToDatabase();
  const products = await Product.find(PUBLIC_PRODUCT).select("slug").lean();
  return products.map((product) => product.slug);
}

export async function getCategorySlugs(): Promise<string[]> {
  cacheLife("minutes");
  cacheTag("categories");

  await connectToDatabase();
  const categories = await Category.find(PUBLIC_CATEGORY).select("slug").lean();
  return categories.map((category) => category.slug);
}

export async function getPublishedPage(slug: string): Promise<StorePage | null> {
  cacheLife("minutes");
  cacheTag("pages", `page-${slug}`);

  await connectToDatabase();
  const page = await Page.findOne({ slug, status: "published" }).lean();
  if (!page) return null;
  return {
    id: page._id.toString(),
    title: page.title,
    slug: page.slug,
    excerpt: page.excerpt,
    content: page.content,
    seoTitle: page.seoTitle,
    seoDescription: page.seoDescription,
    noindex: page.noindex ?? false,
    faqs: (page.faqs ?? []).map((faq) => ({ question: faq.question, answer: faq.answer })),
    updatedAt: (page.updatedAt ?? new Date()).toISOString(),
  };
}

export async function getPublishedPages(): Promise<StorePage[]> {
  cacheLife("minutes");
  cacheTag("pages");

  await connectToDatabase();
  const pages = await Page.find({ status: "published" }).sort({ order: 1, title: 1 }).lean();
  return pages.map((page) => ({
    id: page._id.toString(),
    title: page.title,
    slug: page.slug,
    excerpt: page.excerpt,
    content: page.content,
    seoTitle: page.seoTitle,
    seoDescription: page.seoDescription,
    noindex: page.noindex ?? false,
    faqs: (page.faqs ?? []).map((faq) => ({ question: faq.question, answer: faq.answer })),
    updatedAt: (page.updatedAt ?? new Date()).toISOString(),
  }));
}

export async function getPublishedPageSlugs(): Promise<string[]> {
  cacheLife("minutes");
  cacheTag("pages");

  await connectToDatabase();
  const pages = await Page.find({ status: "published" }).select("slug").lean();
  return pages.map((page) => page.slug);
}

export async function getSitemapEntries() {
  cacheLife("minutes");
  cacheTag("products", "categories", "pages", "campaigns");

  await connectToDatabase();
  const now = new Date();
  const [products, categories, pages, campaigns] = await Promise.all([
    Product.find({ ...PUBLIC_PRODUCT, noindex: { $ne: true } })
      .select("slug updatedAt image gallery images category")
      .lean(),
    Category.find({ ...PUBLIC_CATEGORY, noindex: { $ne: true } })
      .select("slug updatedAt image")
      .lean(),
    Page.find({ status: "published", noindex: { $ne: true } })
      .select("slug updatedAt")
      .lean(),
    Campaign.find({
      active: true,
      endedAt: null,
      pausedAt: null,
      startsAt: { $lte: now },
      endsAt: { $gte: now },
    })
      .select("scope categoryIds productIds excludedProductIds updatedAt")
      .lean(),
  ]);

  const productEntries = products.map((product) => {
    let lastModified = product.updatedAt ?? null;
    const productId = String(product._id);
    const categoryId = String(product.category);

    for (const campaign of campaigns) {
      if (!campaign.updatedAt) continue;
      const excluded = campaign.excludedProductIds.map(String).includes(productId);
      const applies = !excluded && (
        campaign.scope === "store" ||
        (campaign.scope === "products" && campaign.productIds.map(String).includes(productId)) ||
        (campaign.scope === "categories" && campaign.categoryIds.map(String).includes(categoryId))
      );
      if (!applies) continue;
      if (!lastModified || campaign.updatedAt > lastModified) {
        lastModified = campaign.updatedAt;
      }
    }

    const images = product.images?.length
      ? product.images.map((image) => image.src)
      : product.gallery?.length
        ? product.gallery
        : [product.image];

    return { slug: product.slug, updatedAt: lastModified, images };
  });

  const staticPages = [
    { slug: "categories", updatedAt: null as Date | null, images: [] as string[] },
    { slug: "contact", updatedAt: null as Date | null, images: [] as string[] },
    { slug: "privacy-policy", updatedAt: null as Date | null, images: [] as string[] },
    { slug: "terms-and-conditions", updatedAt: null as Date | null, images: [] as string[] },
  ];

  return {
    products: productEntries,
    categories: categories.map((category) => ({
      slug: category.slug,
      updatedAt: category.updatedAt ?? null,
      images: category.image ? [category.image] : [],
    })),
    pages: [
      ...pages.map((page) => ({
        slug: page.slug,
        updatedAt: page.updatedAt ?? null,
        images: [],
      })),
      ...staticPages,
    ],
  };
}

export async function getMerchantFeedProducts(): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products", "categories", "campaigns");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const products = await Product.find(PUBLIC_PRODUCT)
    .sort({ createdAt: 1 })
    .populate("category")
    .lean();

  return products.map((product) => withPricing(serializeProduct(product as never), context));
}

export async function getBestSellerRanking(limit = 10): Promise<ProductType[]> {
  cacheLife("minutes");
  cacheTag("products", "campaigns");

  await connectToDatabase();
  const context = await storefrontPricingContext();
  const products = await Product.find(PUBLIC_PRODUCT)
    .sort({ bestSellerOrder: 1, createdAt: 1 })
    .limit(limit)
    .populate("category")
    .lean();

  return products.map((product) => withPricing(serializeProduct(product as never), context));
}

async function publicProductCounts() {
  return Product.aggregate<{ _id: unknown; count: number }>([
    { $match: PUBLIC_PRODUCT },
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ]);
}

async function publicInStockProductCounts() {
  return Product.aggregate<{ _id: unknown; count: number }>([
    { $match: { ...PUBLIC_PRODUCT, stock: { $gt: 0 } } },
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ]);
}

async function storefrontPricingContext(): Promise<PricingContext> {
  const campaigns = await getPricingCampaigns();
  return { campaigns, now: new Date(), couponApplied: false };
}

function withPricing(product: ProductType, context: PricingContext): ProductType {
  // An unpriced product has no quote to compute; campaigns and variants only
  // become meaningful once its base price has been entered.
  if (product.price == null) return product;

  const base = {
    id: product.id,
    price: product.price,
    categoryId: product.category.id || null,
  };
  const pricing = getEffectivePrice(base, null, context);
  const variantPricing = quoteForVariants(
    base,
    product.variants.map((variant) => ({
      sku: variant.sku,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice ?? null,
    })),
    context,
  );
  return { ...product, pricing, variantPricing };
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
