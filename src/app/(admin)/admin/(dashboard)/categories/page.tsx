import Link from "next/link";
import { PageBody, PageHeader } from "@/components/admin/PageHeader";
import { DataTable, type AdminTableRow } from "@/components/admin/DataTable";
import { ListFilters } from "@/components/admin/ListFilters";
import { statusToneFor } from "@/components/admin/StatusBadge";
import { guardPage } from "@/lib/admin/page-guard";
import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";
import { Product } from "@/models/Product";
import { deleteCategoryAction, bulkCategoryDeleteFormAction } from "@/app/(admin)/admin/(dashboard)/categories/actions";

export const metadata = { title: "Categories" };

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  await guardPage("categories:write");
  const params = await searchParams;
  await connectToDatabase();

  const filter: Record<string, unknown> = {};
  if (params.status === "active") filter.active = true;
  if (params.status === "hidden") filter.active = false;
  if (params.q?.trim()) {
    const pattern = new RegExp(params.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: pattern }, { slug: pattern }];
  }

  const categories = await Category.find(filter).sort({ order: 1, name: 1 }).lean();
  const [visibleCount, hiddenCount] = await Promise.all([
    Category.countDocuments({ active: true }),
    Category.countDocuments({ active: false }),
  ]);
  // The confirmation dialog has to state what a delete really costs, so the
  // subtree is measured over the whole tree — never the filtered rows.
  const allCategories = await Category.find({}).select("_id parent").lean();
  const counts = await Product.aggregate<{ _id: unknown; count: number }>([
    { $match: { category: { $in: allCategories.map((category) => category._id) } } },
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((entry) => [String(entry._id), entry.count]));
  const nameById = new Map(categories.map((category) => [String(category._id), category.name]));

  // Deleting a category takes its subcategories and every product under them,
  // so the confirmation dialog states the full cost: products and descendants.
  const childrenByParent = new Map<string, string[]>();
  for (const category of allCategories) {
    const parent = category.parent ? String(category.parent) : null;
    if (!parent) continue;
    const list = childrenByParent.get(parent) ?? [];
    list.push(String(category._id));
    childrenByParent.set(parent, list);
  }
  const productCountOf = (id: string) => countMap.get(id) ?? 0;
  const categoryConfirm = (id: string, name: string) => {
    const stats = subtreeStats(id);
    const parts = [
      stats.descendants > 0
        ? `its ${stats.descendants} subcategor${stats.descendants === 1 ? "y" : "ies"}`
        : null,
      `its ${stats.products} product${stats.products === 1 ? "" : "s"}`,
    ].filter(Boolean);
    return {
      title: `Delete ${name}?`,
      description: `Deleting this category also removes ${parts.join(" and ")}. This cannot be undone.`,
    };
  };
  const subtreeStats = (id: string): { products: number; descendants: number } => {
    let products = productCountOf(id);
    let descendants = 0;
    for (const child of childrenByParent.get(id) ?? []) {
      const childStats = subtreeStats(child);
      products += childStats.products;
      descendants += 1 + childStats.descendants;
    }
    return { products, descendants };
  };

  const rows: AdminTableRow[] = categories.map((category) => ({
    id: String(category._id),
    cells: {
      name: {
        label: category.name,
        href: `/admin/categories/${category._id}`,
        sub: category.description || undefined,
      },
      parent: {
        label: category.parent ? nameById.get(String(category.parent)) ?? "—" : "Top-level",
        sortValue: category.parent ? nameById.get(String(category.parent)) ?? "" : "",
      },
      slug: { label: `/category/${category.slug}` },
      products: { label: String(countMap.get(String(category._id)) ?? 0), sortValue: countMap.get(String(category._id)) ?? 0 },
      home: { label: category.showOnHome ? "Shown" : "Hidden", sortValue: category.showOnHome ? 1 : 0 },
      status: {
        label: category.active ? "Active" : "Hidden",
        tone: statusToneFor(category.active ? "active" : "archived"),
        sortValue: category.active ? 1 : 0,
      },
      order: { label: String(category.order), sortValue: category.order },
      updated: {
        label: (category.updatedAt ?? new Date()).toLocaleDateString("en-GB"),
        sortValue: (category.updatedAt ?? new Date()).toISOString(),
      },
    },
    confirm: categoryConfirm(String(category._id), category.name),
  }));

  const rowActions = [
    {
      label: "Edit",
      kind: "edit" as const,
      hrefPrefix: "/admin/categories",
    },
    {
      label: "Delete",
      kind: "delete" as const,
      onDeleteAction: deleteCategoryAction,
    },
  ];

  return (
    <>
      <PageHeader
        title="Categories"
        description="Organise products into shopper-friendly groups and control homepage tiles."
        breadcrumbs={[{ label: "Catalog" }, { label: "Categories" }]}
        action={
          <Link
            href="/admin/categories/new"
            className="inline-flex h-9 items-center rounded-[6px] bg-navy px-3.5 text-[13px] font-medium text-white hover:bg-navy-deep"
          >
            New category
          </Link>
        }
      />
      <PageBody>
        <ListFilters
          basePath="/admin/categories"
          params={{ q: params.q, status: params.status }}
          search={{ placeholder: "Name or slug", ariaLabel: "Search categories by name or slug" }}
          pills={[
            { key: "all", label: "All", count: visibleCount + hiddenCount, patch: {}, active: !params.status },
            {
              key: "visible",
              label: "Visible",
              count: visibleCount,
              patch: { status: "active" },
              active: params.status === "active",
            },
            {
              key: "hidden",
              label: "Hidden",
              count: hiddenCount,
              patch: { status: "hidden" },
              active: params.status === "hidden",
            },
          ]}
        />

        <DataTable
          columns={[
            { key: "name", header: "Category" },
            { key: "parent", header: "Super category" },
            { key: "slug", header: "URL" },
            { key: "products", header: "Products", align: "right" },
            { key: "home", header: "Homepage", hideByDefault: true },
            { key: "status", header: "Visibility" },
            { key: "order", header: "Order", align: "right", hideByDefault: true },
            { key: "updated", header: "Updated" },
          ]}
          rows={rows}
          total={rows.length}
          page={1}
          pageSize={Math.max(rows.length, 10)}
          bulkOptions={[{ value: "delete", label: "Delete" }]}
          bulkAction={bulkCategoryDeleteFormAction}
          rowActions={rowActions}
          emptyTitle={params.q || params.status ? "No categories match these filters" : "No categories yet"}
          emptyDescription={
            params.q || params.status
              ? "Adjust the filters to see more categories."
              : "Create a category before adding products so shoppers can browse the catalog."
          }
          defaultSort={{ key: "order", desc: false }}
        />
      </PageBody>
    </>
  );
}
