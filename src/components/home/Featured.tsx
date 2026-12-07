import { CampaignBanner } from "@/components/home/CampaignBanner";
import { SectionTitleBand } from "@/components/home/SectionTitleBand";
import { ProductCard } from "@/components/product/ProductCard";
import type { Product, SiteContentData } from "@/types";

export function Featured({
  content,
  products,
}: {
  content: SiteContentData["featured"];
  products: Product[];
}) {
  return (
    <section id="featured" className="pt-10 lg:pt-[30px]">
      <SectionTitleBand>{content.title}</SectionTitleBand>
      <div className="container-page mt-4">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_418px]">
          <div className="-mx-3 grid grid-cols-2 gap-1 lg:mx-0 lg:grid-cols-3 lg:gap-5">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          <CampaignBanner
            banner={content.banner}
            tone="blue"
            className="hidden lg:flex"
          />
        </div>
      </div>
    </section>
  );
}
