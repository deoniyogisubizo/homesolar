import { PageBody, PageHeader } from "@/components/admin/PageHeader";
import { EMPTY_CATEGORY, CategoryEditor } from "@/components/admin/catalog/CategoryEditor";
import { guardPage } from "@/lib/admin/page-guard";
import { connectToDatabase } from "@/lib/mongodb";
import { Category } from "@/models/Category";

export const metadata = { title: "New category" };

export default async function NewCategoryPage() {
  await guardPage("categories:write");

  await connectToDatabase();
  const parentOptions = await Category.find({ active: { $ne: false }, parent: null })
    .select("name")
    .sort({ order: 1, name: 1 })
    .lean();

  return (
    <>
      <PageHeader
        title="New category"
        description="Groups products across the storefront, navigation and homepage."
        breadcrumbs={[
          { label: "Catalog" },
          { label: "Categories", href: "/admin/categories" },
          { label: "New" },
        ]}
      />
      <PageBody>
        <CategoryEditor
          initial={EMPTY_CATEGORY}
          parentOptions={parentOptions.map((category) => ({
            id: String(category._id),
            name: category.name,
          }))}
        />
      </PageBody>
    </>
  );
}
