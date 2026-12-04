import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { getCategoryTree } from "@/lib/data";
import { buildBreadcrumbList } from "@/lib/jsonld/breadcrumb";
import { getStoreIdentity } from "@/lib/jsonld/store";
import { pageMetadata } from "@/lib/seo/metadata";
import { absoluteUrl } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const store = await getStoreIdentity();
  return pageMetadata({
    title: "Categories",
    description: `Browse every product category available at ${store.name}.`,
    path: "/categories",
    image: store.image,
    imageAlt: store.name,
  });
}

export default async function CategoriesPage() {
  const [superCategories, store] = await Promise.all([getCategoryTree(), getStoreIdentity()]);
  const breadcrumb = buildBreadcrumbList([
    { name: "Home", url: absoluteUrl("/") },
    { name: "Categories", url: absoluteUrl("/categories") },
  ]);

  const isSuperOnly = superCategories.some((superCategory) => (superCategory.children?.length ?? 0) > 0);

  return (
    <div className="container-page py-6 sm:py-10">
      <JsonLd data={breadcrumb} />

      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[11px] text-muted">
        <Link href="/" className="hover:text-navy">Home</Link>
        <span>/</span>
        <span className="text-navy">Categories</span>
      </nav>

      <header className="mt-6 bg-brand-light px-5 py-7 text-navy sm:mt-8 sm:px-8 sm:py-10">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-navy/80">Catalogue</p>
        <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.03em] sm:text-[38px]">Shop by Category</h1>
        <p className="mt-3 max-w-[640px] text-[13px] leading-6 text-navy/70">
          Every product category in the {store.name} catalogue, straight from the live catalogue.
        </p>
      </header>

      {superCategories.length ? (
        <div className="mt-7 space-y-10">
          {superCategories.map((superCategory) => {
            const children = superCategory.children ?? [];
            return (
              <section key={superCategory.id}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                  <div>
                    <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-navy sm:text-[24px]">
                      <Link href={`/category/${superCategory.slug}`} className="hover:text-brand">
                        {superCategory.name}
                      </Link>
                    </h2>
                    <p className="mt-1 text-[12px] text-muted">
                      {superCategory.productCount ?? 0} product
                      {superCategory.productCount === 1 ? "" : "s"}
                      {children.length
                        ? ` · ${children.length} ${children.length === 1 ? "category" : "categories"}`
                        : ""}
                    </p>
                  </div>
                  <Link
                    href={`/category/${superCategory.slug}`}
                    className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-brand transition-colors hover:text-navy"
                  >
                    View all
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </div>

                {children.length ? (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {children.map((category) => (
                      <article
                        key={category.id}
                        className="flex items-center justify-between gap-3 rounded-[6px] border border-line bg-white px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <h3 className="text-[15px] font-semibold leading-snug text-ink">
                            <Link href={`/category/${category.slug}`} className="hover:text-brand">
                              {category.name}
                            </Link>
                          </h3>
                          <p className="mt-1 text-[12px] text-muted">
                            {category.productCount ?? 0} product{category.productCount === 1 ? "" : "s"}
                          </p>
                        </div>
                        <Link
                          href={`/category/${category.slug}`}
                          aria-label={`View all ${category.name}`}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-navy transition-colors hover:border-brand hover:bg-brand-pale"
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </article>
                    ))}
                  </div>
                ) : isSuperOnly ? null : (
                  <p className="mt-4 text-[13px] text-muted">No subcategories yet.</p>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <p className="mt-10 bg-tile px-6 py-14 text-center text-[13px] text-muted">
          No categories yet. They will appear here as soon as they are added.
        </p>
      )}
    </div>
  );
}
