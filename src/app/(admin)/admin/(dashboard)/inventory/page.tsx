import Link from "next/link";
import { PageBody, PageHeader } from "@/components/admin/PageHeader";
import { DataTable, type AdminTableRow } from "@/components/admin/DataTable";
import { statusToneFor } from "@/components/admin/StatusBadge";
import { guardPage } from "@/lib/admin/page-guard";
import { getSetting } from "@/lib/admin/settings";
import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { Product } from "@/models/Product";
import { ListFilters } from "@/components/admin/ListFilters";
import ProductPhotoBoard, { type PhotoBoardProduct } from "@/components/admin/inventory/ProductPhotoBoard";
import { sortCategoriesByPriority, rankStageExpression } from "@/lib/admin/category-priority";
import { bulkProductsFormAction } from "@/app/(admin)/admin/(dashboard)/products/actions";
import { deleteInventoryAction } from "@/app/(admin)/admin/(dashboard)/inventory/actions";

export const metadata = { title: "Inventory" };

/** How the photographer's quick specification line reads when a product has none yet. */
const SPEC_MAX = 90;

/** Shape of the aggregated board query (category resolved to two levels). */
type BoardDocument = {
  _id: unknown;
  name: string;
  shortDescription?: string | null;
  description?: string | null;
  price: number;
  image: string;
  images: Array<{ src: string; thumbSrc: string | null }>;
  categorySlug: string | null;
  categoryName: string | null;
  superSlug: string | null;
};

function truncate(text: string, max: number) {
  const value = text.trim();
  return value.length > max ? `${value.slice(0, max).trimEnd()}…` : value;
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; level?: string; category?: string; noImage?: string; noPrice?: string; page?: string; size?: string }>;
}) {
  const session = await guardPage("inventory:read");
  const params = await searchParams;
  await connectToDatabase();
  const [general, categories] = await Promise.all([
    getSetting("general"),
    Category.find({}).sort({ name: 1 }).select("name slug order parent").lean(),
  ]);

  // The photographer account is a focused capture portal: product name, quick
  // specification and the upload/camera buttons on one row. Everything else
  // (stock columns, movements, pagination) is not part of their job.
  if (session.role === "photographer") {
    const filter: Record<string, unknown> = { publishStatus: { $ne: "archived" } };
    if (params.q?.trim()) {
      const pattern = new RegExp(params.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ name: pattern }, { slug: pattern }];
    }
    if (params.category) {
      const match = categories.find((category) => category.slug === params.category);
      if (match) filter.category = match._id;
    }
    // No image filter
    if (params.noImage === "1") {
      filter.$or = [
        { image: { $in: [null, ""] } },
        { images: { $size: 0 } },
      ];
    }
    // No price filter (price = 0)
    if (params.noPrice === "1") {
      filter.price = 0;
    }

    // Resolve each category to its super category (Solar System, Electronics)
    // so the list can run solar → electronics with accessories last.
    const slugById = new Map(categories.map((category) => [String(category._id), category.slug]));
    const superSlugBySlug = new Map<string, string | null>();
    for (const category of categories) {
      const parentSlug = category.parent ? slugById.get(String(category.parent)) ?? null : null;
      superSlugBySlug.set(category.slug, parentSlug);
    }

    // "All categories" means every product in the catalogue, so the ordering
    // (and the window) is decided in MongoDB: mains first, price high → low.
    const documents = await Product.aggregate<BoardDocument>([
      { $match: filter },
      {
        $lookup: {
          from: "categories",
          localField: "category",
          foreignField: "_id",
          as: "categoryDoc",
        },
      },
      { $unwind: { path: "$categoryDoc", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "categories",
          localField: "categoryDoc.parent",
          foreignField: "_id",
          as: "superDoc",
        },
      },
      { $unwind: { path: "$superDoc", preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          categorySlug: "$categoryDoc.slug",
          categoryName: "$categoryDoc.name",
          superSlug: "$superDoc.slug",
          // Read straight off the looked-up documents: fields added in the
          // same $addFields stage cannot see each other.
          rank: rankStageExpression("$categoryDoc.slug", "$superDoc.slug"),
        },
      },
      { $sort: { rank: 1, price: -1, name: 1 } },
      { $limit: 2000 },
      {
        $project: {
          name: 1,
          slug: 1,
          shortDescription: 1,
          description: 1,
          price: 1,
          image: 1,
          images: 1,
          categorySlug: 1,
          categoryName: 1,
          superSlug: 1,
        },
      },
    ]);

    const currency = general.currencySymbol;
    const rows: PhotoBoardProduct[] = documents.map((product) => ({
      id: String(product._id),
      name: product.name,
      spec: truncate(product.shortDescription || product.description || "", SPEC_MAX) || product.categoryName || "",
      category: product.categoryName ?? "Uncategorised",
      categorySlug: product.categorySlug ?? "",
      superSlug: product.superSlug ?? null,
      price: product.price ?? 0,
      priceLabel: product.price == null ? "Not set" : `${currency} ${product.price.toLocaleString("en-US")}`,
      imageUrl: product.images[0]?.thumbSrc || product.image || null,
      photoCount: product.images.length,
      photos: product.images.map((image) => ({ src: image.src, thumbSrc: image.thumbSrc ?? null })),
    }));

    return (
      <>
        <PageHeader
          title="Product photos"
          description="Capture each product on a white board, then upload at least two angles — front and side."
          breadcrumbs={[{ label: "Catalog" }, { label: "Product photos" }]}
        />
        <PageBody>
          <ProductPhotoBoard
            products={rows}
            categories={sortCategoriesByPriority(
              // Super categories hold no products (products sit on leaves), so
              // picking them would only ever show an empty list.
              categories
                .filter((category) => Boolean(category.parent))
                .map((category) => ({
                  name: category.name,
                  slug: category.slug,
                  order: category.order,
                  superSlug: superSlugBySlug.get(category.slug) ?? null,
                })),
            )}
            initialCategory={params.category ?? ""}
            initialQuery={params.q ?? ""}
            initialNoImage={params.noImage ?? ""}
            initialNoPrice={params.noPrice ?? ""}
          />
        </PageBody>
      </>
    );
  }

  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const pageSize = [10, 20, 50, 100].includes(Number(params.size)) ? Number(params.size) : 20;
  const filter: Record<string, unknown> = { publishStatus: { $ne: "archived" } };
  if (params.level === "low") filter.stock = { $lt: 10 };
  if (params.level === "out") filter.stock = 0;
  if (params.level === "in") filter.stock = { $gte: 10 };
  if (params.q?.trim()) {
    const pattern = new RegExp(params.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: pattern }, { slug: pattern }];
  }
  if (params.category) {
    const match = categories.find((category) => category.slug === params.category);
    if (match) filter.category = match._id;
  }
  // No image filter
  if (params.noImage === "1") {
    filter.$or = [
      { image: { $in: [null, ""] } },
      { images: { $size: 0 } },
    ];
  }
  // No price filter (price = 0)
  if (params.noPrice === "1") {
    filter.price = 0;
  }

  // Build summary filter (without pagination)
  const summaryFilter = { ...filter };
  delete summaryFilter.$or; // Remove search from summary
  
  const [products, total, summary] = await Promise.all([
    Product.find(filter)
      .populate<{ category: { name: string; slug: string } }>("category", "name slug")
      .sort({ stock: 1, name: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    Product.countDocuments(filter),
    Product.aggregate<{
      _id: null;
      units: number;
      value: number;
      low: number;
      out: number;
    }>([
      { $match: summaryFilter },
      {
        $group: {
          _id: null,
          units: { $sum: "$stock" },
          value: { $sum: { $multiply: ["$stock", "$price"] } },
          low: { $sum: { $cond: [{ $lt: ["$stock", 10] }, 1, 0] } },
          out: { $sum: { $cond: [{ $eq: ["$stock", 0] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const totals = summary[0] ?? { units: 0, value: 0, low: 0, out: 0 };
  const money = (value: number) => `${general.currencySymbol} ${value.toLocaleString("en-US")}`;
  const hasFilters = Boolean(params.q || params.level || params.category);

  const rows: AdminTableRow[] = products.map((product) => {
    const variantStock = product.variants.reduce((sum, variant) => sum + variant.stock, 0);
    return {
      id: String(product._id),
      cells: {
        name: {
          label: product.name,
          href: `/admin/inventory/${product._id}`,
          sub: product.variants.length
            ? `${product.variants.length} variants · ${variantStock} units across variants`
            : product.category?.name ?? "Uncategorised",
        },
        category: { label: product.category?.name ?? "Uncategorised" },
        stock: {
          label: String(product.stock),
          sortValue: product.stock,
        },
        threshold: {
          label: String(product.lowStockThreshold ?? 5),
          sortValue: product.lowStockThreshold ?? 5,
        },
        status: {
          label:
            product.status === "out_of_stock"
              ? "Out of stock"
              : product.status === "low_stock"
                ? "Low stock"
                : "In stock",
          tone: statusToneFor(product.status),
          sortValue: product.stock,
        },
        value: {
          label: product.price == null ? "Not set" : money(product.price * product.stock),
          sortValue: (product.price ?? 0) * product.stock,
        },
        updated: {
          label: (product.updatedAt ?? new Date()).toLocaleDateString("en-GB"),
          sortValue: (product.updatedAt ?? new Date()).toISOString(),
        },
      },
    };
  });

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Stock levels across the catalog. Adjustments are logged for every product and variant."
        breadcrumbs={[{ label: "Catalog" }, { label: "Inventory" }]}
        action={
          <Link
            href="/admin/inventory/movements"
            className="inline-flex h-9 items-center rounded-[6px] border border-admin-line bg-white px-3.5 text-[13px] font-medium text-ink hover:bg-tile"
          >
            Movement history
          </Link>
        }
      />
      <PageBody>
        <ListFilters
          basePath="/admin/inventory"
          params={{
            q: params.q,
            level: params.level,
            category: params.category,
            noImage: params.noImage,
            noPrice: params.noPrice,
            size: params.size,
          }}
          search={{ placeholder: "Product name or slug", ariaLabel: "Search inventory by product name or slug" }}
          selects={[
            {
              param: "category",
              ariaLabel: "Filter by category",
              value: params.category,
              options: [
                { value: "", label: "All categories" },
                ...categories.map((category) => ({ value: category.slug, label: category.name })),
              ],
            },
            {
              param: "noImage",
              ariaLabel: "Filter by image state",
              value: params.noImage,
              options: [
                { value: "", label: "Any images" },
                { value: "1", label: "Missing images" },
              ],
            },
            {
              param: "noPrice",
              ariaLabel: "Filter by price state",
              value: params.noPrice,
              options: [
                { value: "", label: "Any price" },
                { value: "1", label: "No price set" },
              ],
            },
          ]}
          pills={[
            { key: "all", label: "All", patch: { level: null }, active: !params.level },
            { key: "in", label: "In stock", patch: { level: "in" }, active: params.level === "in" },
            {
              key: "low",
              label: "Understock",
              count: totals.low,
              patch: { level: "low" },
              active: params.level === "low",
            },
            {
              key: "out",
              label: "Out of stock",
              count: totals.out,
              patch: { level: "out" },
              active: params.level === "out",
            },
          ]}
        >
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-admin-line bg-tile px-3 text-[12px] text-admin-muted">
            Units on hand
            <span className="font-semibold text-ink">{totals.units.toLocaleString("en-US")}</span>
          </span>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-admin-line bg-tile px-3 text-[12px] text-admin-muted">
            Stock value
            <span className="font-semibold text-ink">{money(totals.value)}</span>
          </span>
        </ListFilters>

        <DataTable
          columns={[
            { key: "name", header: "Product" },
            { key: "category", header: "Category", hideByDefault: true },
            { key: "stock", header: "On hand", align: "right" },
            { key: "threshold", header: "Low at", align: "right", hideByDefault: true },
            { key: "status", header: "Status" },
            { key: "value", header: "Stock value", align: "right" },
            { key: "updated", header: "Updated" },
          ]}
          rows={rows}
          total={total}
          page={page}
          pageSize={pageSize}
          emptyTitle={hasFilters ? "No products match these filters" : "Nothing in the catalog yet"}
          emptyDescription={
            hasFilters
              ? "Adjust the search and stock filters to see more products."
              : "Add products first, then track their stock levels here."
          }
          defaultSort={{ key: "stock", desc: false }}
          bulkOptions={[{ value: "delete", label: "Delete" }]}
          bulkAction={bulkProductsFormAction}
          rowActionsDisplay="menu"
          rowActions={[
            { label: "Edit", kind: "edit", hrefPrefix: "/admin/inventory", hint: "E" },
            { label: "Delete", kind: "delete", onDeleteAction: deleteInventoryAction, hint: "Z" },
          ]}
        />
      </PageBody>
    </>
  );
}