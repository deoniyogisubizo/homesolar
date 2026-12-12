import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { CategoryProducts } from "@/components/product/CategoryProducts";
import { JsonLd } from "@/components/seo/JsonLd";
import { CATEGORY_PAGE_SIZE } from "@/lib/catalog/category-page";
import {
  getCategoryBySlug,
  getCategoryProductCount,
  getCategoryRedirect,
  getCategorySlugs,
  getProductsByCategorySlug,
} from "@/lib/data";
import { buildBreadcrumbList } from "@/lib/jsonld/breadcrumb";
import { buildCategoryJsonLd } from "@/lib/jsonld/category";
import { getStoreIdentity } from "@/lib/jsonld/store";
import { pageMetadata } from "@/lib/seo/metadata";
import { seoTitle } from "@/lib/seo/text";
import { absoluteUrl, toAbsoluteUrl } from "@/lib/site";
import type { Category } from "@/types";

export async function generateStaticParams() {
  const slugs = await getCategorySlugs();
  return slugs.map((slug) => ({ slug }));
}

async function resolveCategory(slug: string): Promise<Category | null> {
  const category = await getCategoryBySlug(slug);
  if (category) return category;

  const target = await getCategoryRedirect(slug);
  if (target) permanentRedirect(`/category/${target}`);
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await resolveCategory(slug);

  if (!category) {
    notFound();
  }

  return pageMetadata({
    title: seoTitle(category.seoTitle, category.name),
    description: category.seoDescription || category.description,
    path: `/category/${category.slug}`,
    image: category.bannerImage || category.image,
    imageAlt: category.name,
    noindex: category.noindex,
  });
}

export default function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<CategorySkeleton />}>
      <CategoryContent params={params} />
    </Suspense>
  );
}

async function CategoryContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = await resolveCategory(slug);
  if (!category) notFound();

  const [products, total, store] = await Promise.all([
    getProductsByCategorySlug(category.slug, { limit: CATEGORY_PAGE_SIZE }),
    getCategoryProductCount(category.slug),
    getStoreIdentity(),
  ]);

  const categorySchema = buildCategoryJsonLd({ category, products, store, totalItems: total });
  const breadcrumb = buildBreadcrumbList([
    { name: "Home", url: absoluteUrl("/") },
    { name: category.name, url: toAbsoluteUrl(`/category/${category.slug}`) },
  ]);

  return (
    <div className="container-page py-6 sm:py-10">
      <JsonLd data={categorySchema} />
      <JsonLd data={breadcrumb} />

      <nav className="flex items-center gap-2 text-[11px] text-muted">
        <Link href="/" className="hover:text-navy">Home</Link>
        <span>/</span>
        <span className="text-navy">{category.name}</span>
      </nav>

      <div className="mt-6 bg-brand-light px-5 py-7 text-navy sm:mt-8 sm:px-8 sm:py-10">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-navy/80">Category</p>
        <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.03em] sm:text-[38px]">{category.name}</h1>
        <p className="mt-3 max-w-[640px] text-[13px] leading-6 text-navy/70">{category.description}</p>
      </div>

      {category.children?.length ? (
        <section className="mt-7 sm:mt-9">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-muted">
            Shop by {category.name} category
          </h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {category.children.map((child) => (
              <article
                key={child.id}
                className="flex items-center justify-between gap-3 rounded-[6px] border border-line bg-white px-4 py-3.5"
              >
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-snug text-ink">
                    <Link href={`/category/${child.slug}`} className="hover:text-brand">
                      {child.name}
                    </Link>
                  </h3>
                  <p className="mt-1 text-[12px] text-muted">
                    {child.productCount ?? 0} product{child.productCount === 1 ? "" : "s"}
                  </p>
                </div>
                <Link
                  href={`/category/${child.slug}`}
                  aria-label={`View all ${child.name}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-navy transition-colors hover:border-brand hover:bg-brand-pale"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <CategoryProducts
        categorySlug={category.slug}
        initialProducts={products}
        total={total}
      />
    </div>
  );
}

function CategorySkeleton() {
  return (
    <div className="container-page py-6 sm:py-10">
      <div className="h-40 animate-pulse bg-tile" />
      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="aspect-[144/118] animate-pulse bg-tile" />
        ))}
      </div>
    </div>
  );
}
