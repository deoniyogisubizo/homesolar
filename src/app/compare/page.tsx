import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ProductCompareTable } from "@/components/product/ProductCompareTable";
import { getSetting } from "@/lib/admin/settings";
import { getProductBySlugOrId } from "@/lib/data";

type ComparePageProps = {
  searchParams: Promise<{ ids?: string }>;
};

export const instant = false;

export const metadata: Metadata = {
  title: "Compare products",
  robots: { index: false, follow: false },
};

export default async function ComparePage({ searchParams }: ComparePageProps) {
  const params = await searchParams;
  const ids = params.ids?.split(",").filter(Boolean) ?? [];

  if (ids.length < 2 || ids.length > 4) {
    return (
      <div className="container-page py-12 text-center">
        <h1 className="text-[26px] font-semibold text-ink">Compare products</h1>
        <p className="mt-4 text-muted">Select 2 to 4 products to compare.</p>
        <Link href="/" className="mt-6 inline-flex items-center gap-2 text-brand hover:underline">
          Continue shopping
        </Link>
      </div>
    );
  }

  const personalization = await getSetting("personalization");
  if (!personalization.compare.enabled) {
    notFound();
  }

  const [products, general] = await Promise.all([
    Promise.all(ids.map((id) => getProductBySlugOrId(id).then((p) => (p ? { ...p, originalId: id } : null)))),
    getSetting("general"),
  ]);

  const validProducts = products.filter((p): p is NonNullable<typeof p> => p !== null);
  if (validProducts.length < 2) {
    notFound();
  }

  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[11px] text-muted">
        <Link href="/" className="hover:text-navy">Home</Link>
        <span>/</span>
        <span className="text-ink">Compare</span>
      </nav>

      <h1 className="mt-6 text-[26px] font-semibold tracking-[-0.03em] text-ink sm:text-[34px]">Compare products</h1>
      <p className="mt-2 text-[13px] text-muted">
        {validProducts.length} product{validProducts.length > 1 ? "s" : ""} selected
      </p>

      <ProductCompareTable products={validProducts} currencySymbol={general.currencySymbol} />
    </div>
  );
}